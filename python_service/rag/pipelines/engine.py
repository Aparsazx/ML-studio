import time
from typing import Any, Dict, List

from .validator import validate_pipeline_graph


def execute_pipeline_trace(nodes: List[Dict[str, Any]], edges: List[Dict[str, str]]) -> Dict[str, Any]:
    validation = validate_pipeline_graph(nodes, edges)
    if not validation["valid"]:
        return {"valid": False, "errors": validation["errors"], "logs": []}

    node_map = {str(n["id"]): n for n in nodes}
    logs: List[Dict[str, Any]] = []
    for nid in validation["order"]:
        node = node_map[nid]
        t0 = time.perf_counter()
        logs.append(
            {
                "nodeId": nid,
                "nodeType": node.get("nodeType"),
                "label": node.get("label", nid),
                "status": "completed",
                "elapsedMs": round((time.perf_counter() - t0) * 1000, 3),
            }
        )
    return {"valid": True, "errors": [], "logs": logs}
