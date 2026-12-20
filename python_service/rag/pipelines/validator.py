from collections import defaultdict, deque
from typing import Any, Dict, List

VALID_NODE_TYPES = {
    "document_input",
    "document_loader",
    "text_cleaner",
    "metadata_extractor",
    "text_splitter",
    "embedding_generator",
    "vector_database",
    "query_input",
    "query_embedding",
    "retriever",
    "hybrid_search",
    "reranker",
    "context_builder",
    "prompt_template",
    "llm",
    "output_parser",
    "citation_generator",
    "response_output",
}


def validate_pipeline_graph(nodes: List[Dict[str, Any]], edges: List[Dict[str, str]]) -> Dict[str, Any]:
    errors: List[str] = []
    if not nodes:
        return {"valid": False, "errors": ["Pipeline contains no nodes."], "order": []}

    node_map = {str(n["id"]): n for n in nodes}
    for n in nodes:
        if n.get("nodeType") not in VALID_NODE_TYPES:
            errors.append(f"Unsupported node type: {n.get('nodeType')}")

    adj: Dict[str, List[str]] = defaultdict(list)
    indeg: Dict[str, int] = {nid: 0 for nid in node_map}
    for e in edges:
        src, dst = str(e.get("source", "")), str(e.get("target", ""))
        if src not in node_map or dst not in node_map:
            errors.append(f"Edge references missing node ({src} -> {dst}).")
            continue
        if src == dst:
            errors.append(f"Self-loop detected on node {src}.")
            continue
        adj[src].append(dst)
        indeg[dst] += 1

    q = deque([nid for nid, deg in indeg.items() if deg == 0])
    order: List[str] = []
    while q:
        cur = q.popleft()
        order.append(cur)
        for nxt in adj[cur]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                q.append(nxt)

    if len(order) != len(node_map):
        errors.append("Cycle detected in RAG pipeline graph; pipelines must be directed acyclic graphs (DAG).")

    return {"valid": len(errors) == 0, "errors": errors, "order": order}
