import os
import sys
import logging
import re
import time
import gc
import pickle
from collections import OrderedDict
import shutil
from typing import List, Optional, Dict, Any, Union

from langchain_ollama import OllamaEmbeddings, ChatOllama
from langchain_chroma import Chroma
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnablePassthrough
from langchain_core.output_parsers import StrOutputParser
from langchain_community.retrievers import BM25Retriever
from langchain_core.documents import Document

# Handle EnsembleRetriever location based on installed langchain version
try:
    from langchain.retrievers import EnsembleRetriever
except (ImportError, ModuleNotFoundError):
    try:
        from langchain_classic.retrievers import EnsembleRetriever
    except (ImportError, ModuleNotFoundError):
        EnsembleRetriever = None

def compute_weighted_rrf(doc_lists: List[List[Any]], weights: List[float], k: int = 60) -> List[Any]:
    """Computes exact Reciprocal Rank Fusion (Cormack et al., SIGIR 2009)."""
    scores: Dict[str, float] = {}
    doc_map: Dict[str, Any] = {}
    for docs, weight in zip(doc_lists, weights):
        for rank, doc in enumerate(docs):
            key = doc.page_content.strip()[:150]
            doc_map[key] = doc
            scores[key] = scores.get(key, 0.0) + weight / (k + rank + 1)
    sorted_keys = sorted(scores.keys(), key=lambda x: scores[x], reverse=True)
    return [doc_map[key] for key in sorted_keys]

class Config:
    """System-wide configuration parameters."""
    BASE_DIR: str = os.path.dirname(os.path.abspath(__file__))
    DB_BASE_PATH: str = os.getenv("DB_BASE_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "db", "vector_stores"))
    BM25_CACHE_PATH: str = os.getenv("BM25_CACHE_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "db", "bm25_caches"))
    RAW_DATA_PATH: str = os.getenv("RAW_DATA_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "raw"))
    EMBEDDING_MODEL: str = "bge-m3"
    LLM_MODEL: str = "qwen2.5:7b"
    TEMPERATURE: float = 0.0
    CONTEXT_WINDOW: int = int(os.getenv("CONTEXT_WINDOW", "3072"))
    MAX_TOKENS: int = 1024
    KEEP_ALIVE: str = os.getenv("OLLAMA_KEEP_ALIVE", "30s")
    BM25_CACHE_MAX_DOMAINS: int = max(1, int(os.getenv("BM25_CACHE_MAX_DOMAINS", "2")))
    NUM_GPU: Optional[int] = int(os.getenv("OLLAMA_NUM_GPU")) if os.getenv("OLLAMA_NUM_GPU") is not None else None

# Configure standard logger
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Initialize LLM and Embedding components
try:
    embedding_kwargs = {"model": Config.EMBEDDING_MODEL}
    llm_kwargs = {
        "model": Config.LLM_MODEL,
        "temperature": Config.TEMPERATURE,
        "num_ctx": Config.CONTEXT_WINDOW,
        "num_predict": Config.MAX_TOKENS,
        "keep_alive": Config.KEEP_ALIVE
    }
    if Config.NUM_GPU is not None:
        embedding_kwargs["num_gpu"] = Config.NUM_GPU
        llm_kwargs["num_gpu"] = Config.NUM_GPU

    embeddings = OllamaEmbeddings(**embedding_kwargs)
    llm = ChatOllama(**llm_kwargs)
except Exception as e:
    logger.error(f"Failed to initialize Ollama components: {e}")
    embeddings = None
    llm = None

# Global caches for optimization
_db_cache: Dict[str, Chroma] = {}
_bm25_cache: "OrderedDict[str, BM25Retriever]" = OrderedDict()


def _set_bm25_cache(cache_key: str, retriever: BM25Retriever) -> None:
    """Bounded LRU cache for BM25 retrievers to cap RAM usage on 16GB hosts."""
    if cache_key in _bm25_cache:
        _bm25_cache.move_to_end(cache_key)
    _bm25_cache[cache_key] = retriever
    while len(_bm25_cache) > Config.BM25_CACHE_MAX_DOMAINS:
        evicted_key, _ = _bm25_cache.popitem(last=False)
        logger.info(f"Evicted BM25 cache for '{evicted_key}' (LRU cap={Config.BM25_CACHE_MAX_DOMAINS}).")
        gc.collect()
_llm_cache: Dict[tuple, ChatOllama] = {}
_domains_cache: List[str] = []
_domains_cache_ts: float = 0.0
_DOMAINS_TTL: float = 30.0

if llm is not None:
    _llm_cache[(Config.LLM_MODEL, float(Config.TEMPERATURE), int(Config.MAX_TOKENS), Config.NUM_GPU)] = llm


def get_llm(
    model: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    num_gpu: Optional[int] = None,
) -> Optional[ChatOllama]:
    """Returns a cached ChatOllama instance honoring per-request user LLM preferences."""
    resolved_model = (model.strip() if isinstance(model, str) and model.strip() else None) or Config.LLM_MODEL
    resolved_temp = float(temperature) if temperature is not None else float(Config.TEMPERATURE)
    resolved_max_tokens = int(max_tokens) if max_tokens is not None else int(Config.MAX_TOKENS)
    resolved_num_gpu = num_gpu if num_gpu is not None else Config.NUM_GPU

    cache_key = (resolved_model, resolved_temp, resolved_max_tokens, resolved_num_gpu)
    cached = _llm_cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        kwargs: Dict[str, Any] = {
            "model": resolved_model,
            "temperature": resolved_temp,
            "num_ctx": Config.CONTEXT_WINDOW,
            "num_predict": resolved_max_tokens,
            "keep_alive": Config.KEEP_ALIVE,
        }
        if resolved_num_gpu is not None:
            kwargs["num_gpu"] = resolved_num_gpu
        instance = ChatOllama(**kwargs)
        _llm_cache[cache_key] = instance
        return instance
    except Exception as e:
        logger.error(f"Failed to initialize ChatOllama for key {cache_key}: {e}")
        return llm


def get_active_domains() -> List[str]:
    """Retrieves list of active domains from disk with TTL caching.

    Returns:
        A list of domain names.
    """
    global _domains_cache, _domains_cache_ts
    now = time.monotonic()
    if _domains_cache and (now - _domains_cache_ts) < _DOMAINS_TTL:
        return _domains_cache

    raw_path = Config.RAW_DATA_PATH
    defaults = ["it", "math", "physics", "electronics"]
    if not os.path.exists(raw_path):
        _domains_cache = defaults
        _domains_cache_ts = now
        return defaults
    try:
        domains = [d for d in os.listdir(raw_path) if os.path.isdir(os.path.join(raw_path, d)) and not d.startswith(".")]
        for d in defaults:
            if d not in domains:
                domains.append(d)
        _domains_cache = domains
        _domains_cache_ts = now
        return domains
    except Exception as e:
        logger.warning(f"Error reading domains from disk: {e}. Using defaults.")
        return defaults


def clear_rag_caches(clear_disk_bm25: bool = False) -> None:
    """Invalidates all runtime RAG cache structures."""
    global _db_cache, _bm25_cache, _domains_cache, _domains_cache_ts
    _db_cache.clear()
    _bm25_cache.clear()
    _domains_cache = []
    _domains_cache_ts = 0.0
    if clear_disk_bm25 and os.path.exists(Config.BM25_CACHE_PATH):
        try:
            shutil.rmtree(Config.BM25_CACHE_PATH)
            logger.info("Disk BM25 caches have been removed.")
        except Exception as e:
            logger.warning(f"Could not remove disk BM25 cache: {e}")
    logger.info("All RAG caches have been successfully invalidated.")


def get_vector_db(domain: str) -> Optional[Chroma]:
    """Retrieves or instantiates the Chroma vector store for a domain.

    Args:
        domain: Domain target string.

    Returns:
        The cached Chroma instance or None if not found.
    """
    if domain in _db_cache:
        return _db_cache[domain]

    db_path = os.path.join(Config.DB_BASE_PATH, f"{domain}_index")
    if not os.path.exists(db_path):
        logger.warning(f"Database path not found: {db_path}")
        return None

    db = Chroma(
        persist_directory=db_path,
        embedding_function=embeddings,
        collection_name=f"{domain}_collection"
    )
    _db_cache[domain] = db
    return db


_DOMAIN_KEYWORDS: Dict[str, List[str]] = {
    "it": [
        "it", "information technology", "computer science", "computer", "software",
        "programming", "algorithm", "python", "java", "javascript", "typescript",
        "code", "coding", "network", "networking", "database", "sql", "cloud",
        "docker", "kubernetes", "deep learning", "machine learning", "neural network",
        "transformer", "self-attention", "attention mechanism", "resnet", "bert",
        "gpt", "llm", "nlp", "computer vision", "mapreduce", "distributed system",
        "operating system", "compiler", "cybersecurity", "encryption", "rag",
        "retrieval augmented", "công nghệ thông tin", "lập trình", "thuật toán",
        "học sâu", "học máy", "mạng máy tính", "cơ sở dữ liệu", "trí tuệ nhân tạo", "phần mềm",
    ],
    "physics": [
        "physics", "quantum", "gravity", "gravitational", "ligo", "black hole",
        "relativity", "mechanics", "cosmology", "cosmological", "cosmological inflation",
        "thermodynamics", "electromagnetism", "photon", "boson", "fermion",
        "spacetime", "wavefunction", "schrodinger", "heisenberg", "particle",
        "optics", "superconductor", "kinetic energy", "conservation of energy",
        "vật lý", "lượng tử", "hấp dẫn", "tương đối", "nhiệt động lực", "điện từ",
        "cơ học", "năng lượng", "bảo toàn năng lượng", "quang học", "hạt nhân",
    ],
    "math": [
        "math", "mathematics", "calculus", "integral", "derivative", "differential equation",
        "equation", "riemann", "prime number", "theorem", "proof", "algebra",
        "linear algebra", "matrix", "eigenvalue", "topology", "geometry",
        "probability", "statistics", "convergent", "sequence", "series", "limit",
        "polynomial", "fourier", "laplace", "optimization", "manifold", "stochastic",
        "toán học", "đạo hàm", "tích phân", "phương trình", "định lý", "đại số",
        "ma trận", "xác suất", "thống kê", "hình học", "giới hạn", "chuỗi hội tụ",
    ],
    "electronics": [
        "electronics", "electronic", "circuit", "cmos", "transistor", "mosfet",
        "fpga", "asic", "vlsi", "microcontroller", "pcb", "semiconductor",
        "diode", "capacitor", "resistor", "inductor", "voltage", "amplifier",
        "op-amp", "oscillator", "neuromorphic", "hardware", "sensor",
        "signal processing", "antenna", "rf", "sram", "dram",
        "điện tử", "mạch điện", "bán dẫn", "vi mạch", "cảm biến", "điện áp", "phần cứng",
    ],
    "medicine": [
        "medicine", "medical", "clinical", "mitosis", "meiosis", "antibiotic",
        "vaccine", "virus", "bacteria", "pathology", "diagnosis", "therapy",
        "treatment", "drug", "pharmacology", "oncology", "cancer", "tumor",
        "cardiology", "neurology", "immunology", "genome", "genomics", "dna",
        "rna", "mrna", "protein", "cell", "disease", "patient", "surgery",
        "hospital", "epidemiology", "covid", "symptom",
        "y học", "y tế", "bệnh", "thuốc", "kháng sinh", "điều trị", "chẩn đoán",
        "vắc xin", "tế bào", "ung thư", "lâm sàng",
    ],
    "law": [
        "law", "legal", "litigation", "arbitration", "statute", "legislation",
        "jurisdiction", "court", "judge", "verdict", "contract", "tort",
        "constitution", "constitutional", "criminal", "civil law", "intellectual property",
        "patent", "copyright", "trademark", "compliance", "regulation", "treaty",
        "plaintiff", "defendant", "attorney", "lawsuit",
        "luật", "pháp luật", "pháp lý", "tòa án", "tranh tụng", "trọng tài",
        "hợp đồng", "hiến pháp", "hình sự", "dân sự", "sở hữu trí tuệ",
    ],
    "economics": [
        "economics", "economic", "economy", "macroeconomics", "microeconomics",
        "inflation", "deflation", "credit", "monetary policy", "fiscal policy",
        "gdp", "interest rate", "central bank", "market", "supply and demand",
        "trade", "tariff", "finance", "financial", "investment", "stock", "bond",
        "banking", "recession", "unemployment", "taxation", "equilibrium",
        "elasticity", "portfolio",
        "kinh tế", "lạm phát", "tín dụng", "tài chính", "ngân hàng", "lãi suất",
        "thị trường", "tiền tệ", "đầu tư", "thuế", "chứng khoán",
    ],
    "agriculture": [
        "agriculture", "agricultural", "farming", "farm", "crop", "crop yield",
        "yield", "irrigation", "drip irrigation", "soil", "fertilizer",
        "pesticide", "herbicide", "harvest", "livestock", "agronomy",
        "horticulture", "forestry", "aquaculture", "greenhouse", "seed",
        "germination", "drought", "photosynthesis", "compost",
        "nông nghiệp", "tưới tiêu", "tưới nhỏ giọt", "cây trồng", "năng suất",
        "đất trồng", "phân bón", "thuốc trừ sâu", "thu hoạch", "chăn nuôi",
    ],
}

# Precompile Unicode word-boundary patterns for all 8 domains
_DOMAIN_PATTERNS: Dict[str, List[tuple]] = {
    dom: [
        (re.compile(rf"(?<!\w){re.escape(kw)}(?!\w)", re.IGNORECASE | re.UNICODE), 2 if " " in kw else 1)
        for kw in kws
    ]
    for dom, kws in _DOMAIN_KEYWORDS.items()
}


def classify_domain(query: str) -> str:
    """Classifies query topic into one of the active domains using word-boundary heuristics + LLM fallback.

    Args:
        query: User input query.

    Returns:
        The matched domain name.
    """
    query_lower = query.lower()
    active_domains = get_active_domains()
    known_domains = list(dict.fromkeys(active_domains + list(_DOMAIN_KEYWORDS.keys())))

    # Word-boundary scored routing across all 8 domains (prevents substring hits like 'gravitational' -> 'it')
    scores: Dict[str, int] = {}
    for dom, patterns in _DOMAIN_PATTERNS.items():
        if dom not in known_domains:
            continue
        score = 0
        for pat, weight in patterns:
            if pat.search(query_lower):
                score += weight
        if score > 0:
            scores[dom] = score

    if scores:
        best_domain = max(scores.items(), key=lambda item: item[1])[0]
        return best_domain

    # Direct word-boundary check for any custom domains on disk
    for d in active_domains:
        variants = {d, d.replace("_", " "), d.replace("-", " ")}
        for v in variants:
            if re.search(rf"(?<!\w){re.escape(v)}(?!\w)", query_lower, flags=re.UNICODE):
                return d

    if not llm:
        return "physics"

    categories_str = ", ".join(f"'{d}'" for d in active_domains)
    prompt = ChatPromptTemplate.from_template(f"""
    You are a professional router. Classify the following question into one of these categories: 
    {categories_str}.
    If it doesn't fit any, choose the closest one.
    Answer ONLY with the category name in lowercase.
    
    Question: {{query}}
    Category:""")

    chain = prompt | llm | StrOutputParser()
    try:
        domain = chain.invoke({"query": query}).strip().lower()
        if domain not in active_domains:
            logger.info(f"LLM returned unknown domain '{domain}'. Defaulting to 'physics'.")
            return "physics"
        return domain
    except Exception as e:
        logger.error(f"Domain classification failed: {e}")
        return "physics"


def find_exact_source_path(db: Chroma, target_file: str) -> Optional[str]:
    """Resolves the absolute source path of a document inside Chroma DB metadata.

    Args:
        db: Active ChromaDB instance.
        target_file: Document base filename.

    Returns:
        The resolved source path or None.
    """
    try:
        db_data = db.get()
        if db_data and db_data.get('metadatas'):
            for meta in db_data['metadatas']:
                if meta and 'source' in meta:
                    source_val = meta['source']
                    if os.path.basename(source_val).lower() == target_file.lower():
                        return source_val
    except Exception as e:
        logger.error(f"Error finding exact source path: {e}")
    return None


def get_bm25_retriever(db: Chroma, domain: str, k: int = 5, target_file: str = None, force_rebuild: bool = False) -> Optional[BM25Retriever]:
    """Generates or loads a cached BM25 sparse retriever from disk/memory.

    Args:
        db: Active ChromaDB instance.
        domain: Domain target string.
        k: Chunk return limit.
        target_file: Restricting filter source path.
        force_rebuild: Whether to force rebuilding cache from ChromaDB.

    Returns:
        BM25Retriever instance or None.
    """
    safe_target = re.sub(r'[^a-zA-Z0-9_\-]', '_', os.path.basename(target_file)) if target_file else ""
    cache_key = f"{domain}_{safe_target}" if safe_target else domain

    # 1. Check in-memory cache
    if not force_rebuild and cache_key in _bm25_cache:
        _bm25_cache.move_to_end(cache_key)
        retriever = _bm25_cache[cache_key]
        retriever.k = k
        return retriever

    # 2. Check disk cache
    os.makedirs(Config.BM25_CACHE_PATH, exist_ok=True)
    cache_file = os.path.join(Config.BM25_CACHE_PATH, f"{cache_key}_bm25.pkl")
    if not force_rebuild and os.path.exists(cache_file):
        try:
            with open(cache_file, "rb") as f:
                retriever = pickle.load(f)
            retriever.k = k
            _set_bm25_cache(cache_key, retriever)
            logger.info(f"Loaded BM25 retriever for key '{cache_key}' from disk cache.")
            return retriever
        except Exception as e:
            logger.warning(f"Corrupt BM25 disk cache for '{cache_key}', rebuilding: {e}")

    # 3. Build safely using batch extraction to prevent SQLite variable limit
    try:
        logger.info(f"Building persistent BM25 retriever cache for key '{cache_key}'...")
        collected_docs: List[Document] = []
        batch_size = 500

        if target_file:
            target_path = find_exact_source_path(db, target_file) or os.path.join(Config.RAW_DATA_PATH, domain, target_file)
            docs_data = db.get(where={"source": target_path})
            if docs_data and docs_data.get('documents'):
                for i, text in enumerate(docs_data['documents']):
                    meta = docs_data['metadatas'][i] if docs_data.get('metadatas') else {}
                    collected_docs.append(Document(page_content=text, metadata=meta))
        else:
            offset = 0
            while True:
                batch = db._collection.get(
                    limit=batch_size,
                    offset=offset,
                    include=['documents', 'metadatas']
                )
                if not batch or not batch['documents']:
                    break

                for i, text in enumerate(batch['documents']):
                    meta = batch['metadatas'][i] if batch.get('metadatas') else {}
                    collected_docs.append(Document(page_content=text, metadata=meta))

                offset += len(batch['documents'])
                if len(batch['documents']) < batch_size:
                    break

        if not collected_docs:
            logger.warning(f"No documents found to build BM25 retriever for key '{cache_key}'.")
            return None

        retriever = BM25Retriever.from_documents(collected_docs)
        retriever.k = k

        # Save to disk cache
        try:
            with open(cache_file, "wb") as f:
                pickle.dump(retriever, f)
            logger.info(f"Successfully cached BM25 retriever to disk: {cache_file} ({len(collected_docs)} chunks).")
        except Exception as save_err:
            logger.warning(f"Failed to write BM25 disk cache: {save_err}")

        _set_bm25_cache(cache_key, retriever)
        return retriever
    except Exception as e:
        logger.error(f"Failed to create BM25 retriever for '{cache_key}': {e}")
        return None


def retrieve_context(query: str, domain: str, k: int = 5, target_file: Optional[str] = None) -> str:
    """Executes Hybrid Search combining BM25 and Vector retrievals.

    Args:
        query: User search query.
        domain: Target document domain.
        k: Target retrieval limit.
        target_file: Explicit target filename if specified.

    Returns:
        Formatted context string containing sources.
    """
    query_lower = query.lower()

    if target_file:
        found_domain = None
        for d in get_active_domains():
            domain_path = os.path.join("data/raw", d)
            if os.path.exists(domain_path) and target_file in os.listdir(domain_path):
                found_domain = d
                break
        if found_domain:
            domain = found_domain
            logger.info(f"Explicitly targeting PDF '{target_file}' in domain '{domain}'.")
        else:
            logger.warning(f"Explicit target PDF '{target_file}' not found in raw data directories.")
    else:
        found_override = False
        for d in get_active_domains():
            domain_path = os.path.join("data/raw", d)
            if os.path.exists(domain_path):
                for file in os.listdir(domain_path):
                    if file.lower().endswith(".pdf"):
                        name_without_ext = file[:-4]
                        if file.lower() in query_lower or (len(name_without_ext) > 5 and name_without_ext.lower() in query_lower):
                            logger.info(f"Found target PDF '{file}' in domain '{d}' on disk. Overriding domain to '{d}'.")
                            domain = d
                            target_file = file
                            found_override = True
                            break
                if found_override:
                    break

    db = get_vector_db(domain)
    if not db:
        return "No database found for this domain."

    search_kwargs: Dict[str, Any] = {"k": k}
    if target_file:
        target_path = find_exact_source_path(db, target_file) or os.path.join("data/raw", domain, target_file)
        search_kwargs["filter"] = {"source": target_path}
        logger.info(f"Restricting ChromaDB search to target PDF: {target_path}")

        summary_keywords = ["tóm tắt", "tóm lược", "sơ lược", "giới thiệu", "khái quát", "summarize", "summary", "overview", "introduction", "intro"]
        is_summary_req = any(kw in query_lower for kw in summary_keywords)

        if is_summary_req:
            logger.info("Summary request detected for target PDF. Retrieving sorted pages directly.")
            all_chunks_data = db.get(where={"source": target_path})
            if all_chunks_data and all_chunks_data.get('documents'):
                all_docs = [
                    Document(
                        page_content=content,
                        metadata=all_chunks_data['metadatas'][i] if all_chunks_data.get('metadatas') else {}
                    )
                    for i, content in enumerate(all_chunks_data['documents'])
                ]
                all_docs.sort(key=lambda d: d.metadata.get('page', 0))

                selected_docs = all_docs if len(all_docs) <= 15 else all_docs[:k]
                formatted_chunks = []
                for doc in selected_docs:
                    src = doc.metadata.get('source', 'Unknown Source')
                    page = doc.metadata.get('page', 'Unknown Page')
                    formatted_chunks.append(f"--- Source: {src} (Page {page}) ---\n{doc.page_content}")

                logger.info(f"Direct page retrieval selected {len(selected_docs)} chunks from target PDF.")
                return "\n\n".join(formatted_chunks)

    vector_retriever = db.as_retriever(search_kwargs=search_kwargs)
    bm25_retriever = get_bm25_retriever(db, domain=domain, k=k, target_file=target_file)

    try:
        if bm25_retriever:
            semantic_indicators = ["giải thích", "tại sao", "như thế nào", "ý nghĩa", "khái niệm", "what is", "why", "how", "explain", "describe", "mô tả"]
            is_semantic = any(ind in query_lower for ind in semantic_indicators)

            if is_semantic:
                logger.info("Semantic query detected. Using dense-heavy weights [0.3 BM25, 0.7 Vector].")
                weights = [0.3, 0.7]
            else:
                logger.info("Keyword-precise query detected. Using sparse-heavy weights [0.6 BM25, 0.4 Vector].")
                weights = [0.6, 0.4]

            if EnsembleRetriever:
                ensemble_retriever = EnsembleRetriever(
                    retrievers=[bm25_retriever, vector_retriever],
                    weights=weights
                )
                filtered_docs = ensemble_retriever.invoke(query)
            else:
                b_docs = bm25_retriever.invoke(query)
                v_docs = vector_retriever.invoke(query)
                filtered_docs = compute_weighted_rrf([b_docs, v_docs], weights=weights, k=60)
        else:
            filtered_docs = vector_retriever.invoke(query)
    except Exception as e:
        logger.error(f"Retrieval failed: {e}")
        return "Error occurred during information retrieval."

    if not filtered_docs:
        return "No relevant information found in the database."

    # Deduplicate overlapping context chunks
    seen_contents = set()
    unique_docs = []
    for d in filtered_docs:
        snippet = d.page_content.strip()[:150]
        if snippet not in seen_contents:
            seen_contents.add(snippet)
            unique_docs.append(d)

    final_docs = unique_docs[:k]
    logger.info(f"Retrieved {len(final_docs)} unique documents after deduplication.")

    return "\n\n".join([
        f"--- Source: {d.metadata.get('source', 'Unknown')} (Page {d.metadata.get('page', '?')}) ---\n{d.page_content}"
        for d in final_docs
    ])


def generate_answer(query: str, context: str) -> str:
    """Generates structured answer using LLM from provided context.

    Args:
        query: User input query.
        context: Context facts text.

    Returns:
        Response string from the LLM.
    """
    if not llm:
        return "LLM not initialized."

    template = """
    You are a professional scientific assistant. Use the following [CONTEXT] to answer the user's [QUESTION].
    
    MANDATORY RULES:
    1. Only use the information provided in the [CONTEXT]. Do not invent external knowledge.
    2. If the [CONTEXT] does not contain enough information, state: "I'm sorry, the provided documents do not contain enough information to answer this question."
    3. Your answer must be clear, structured, and highly accurate.
    4. Provide citations (filename and page number) whenever possible.

    [CONTEXT]:
    {context}

    [QUESTION]:
    {query}

    [ANSWER]:
    """

    prompt = ChatPromptTemplate.from_template(template)
    chain = prompt | llm | StrOutputParser()

    print("\n--- AI Response ---")
    full_response = ""
    try:
        for chunk in chain.stream({"query": query, "context": context}):
            print(chunk, end="", flush=True)
            full_response += chunk
    except Exception as e:
        logger.error(f"Generation failed: {e}")
        return f"Error during generation: {e}"

    print("\n-------------------\n")
    return full_response
