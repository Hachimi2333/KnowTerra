"""Preset knowledge-node icons and strict SVG sanitization for model-generated icons."""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

MAX_SVG_LENGTH = 2000
MAX_PRIMITIVES = 24

_ALLOWED_TAGS = frozenset({"path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "g"})
_ALLOWED_ATTRS = frozenset({
    "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2",
    "width", "height", "points", "fill", "stroke", "stroke-width",
    "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "transform",
})
_SAFE_NUMBER = re.compile(r"^-?\d+(?:\.\d+)?$")
_SAFE_POINTS = re.compile(r"^[\d\s.,+-]+$")
_SAFE_PATH_D = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9\s.,+-]+$")
_SAFE_DASHARRAY = re.compile(r"^[\d\s.,]+$")
_SAFE_TRANSFORM = re.compile(
    r"^(?:\s*(?:translate|rotate|scale)\(\s*-?\d+(?:\.\d+)?(?:\s*[,\s]\s*-?\d+(?:\.\d+)?){0,2}\s*\)\s*)+$"
)
_SAFE_LINECAP = frozenset({"butt", "round", "square"})
_SAFE_LINEJOIN = frozenset({"miter", "round", "bevel"})
_UNSAFE_FRAGMENT = re.compile(r"<!|<\?|javascript:|data:|url\s*\(", re.IGNORECASE)


def _svg(body: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" '
        'fill="none" stroke="currentColor" stroke-width="1.75" '
        f'stroke-linecap="round" stroke-linejoin="round">{body}</svg>'
    )


PRESET_ICONS: dict[str, str] = {
    "array": _svg(
        '<rect x="2.5" y="9" width="19" height="7" rx="1.5"/>'
        '<line x1="7.25" y1="9" x2="7.25" y2="16"/>'
        '<line x1="12" y1="9" x2="12" y2="16"/>'
        '<line x1="16.75" y1="9" x2="16.75" y2="16"/>'
        '<path d="M9.6 4v3m0 0-1.6-1.5M9.6 7l1.6-1.5"/>'
        '<circle cx="9.6" cy="12.5" r="1" fill="currentColor" stroke="none"/>'
    ),
    "linked-list": _svg(
        '<rect x="2" y="9" width="5.5" height="6" rx="1.3"/>'
        '<rect x="9.5" y="9" width="5.5" height="6" rx="1.3"/>'
        '<rect x="17" y="9" width="5" height="6" rx="1.3"/>'
        '<line x1="7.5" y1="12" x2="9.5" y2="12"/>'
        '<line x1="15" y1="12" x2="17" y2="12"/>'
        '<circle cx="5.5" cy="12" r="0.8" fill="currentColor" stroke="none"/>'
        '<circle cx="13" cy="12" r="0.8" fill="currentColor" stroke="none"/>'
    ),
    "stack": _svg(
        '<path d="M5 9v10a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9"/>'
        '<line x1="8" y1="17" x2="16" y2="17"/>'
        '<line x1="8" y1="13.5" x2="16" y2="13.5"/>'
        '<path d="M12 3v6.5m0 0L9.5 7M12 9.5 14.5 7"/>'
    ),
    "queue": _svg(
        '<line x1="5" y1="7.5" x2="19" y2="7.5"/>'
        '<line x1="5" y1="16.5" x2="19" y2="16.5"/>'
        '<rect x="7" y="10" width="3" height="4" rx="0.8"/>'
        '<rect x="12" y="10" width="3" height="4" rx="0.8"/>'
        '<path d="M2 12h3m0 0-1.3-1.4M5 12l-1.3 1.4"/>'
        '<path d="M18.5 12H22m0 0-1.4-1.4M22 12l-1.4 1.4"/>'
    ),
    "binary-tree": _svg(
        '<circle cx="12" cy="5" r="2.2"/>'
        '<circle cx="6.5" cy="12.5" r="2"/>'
        '<circle cx="17.5" cy="12.5" r="2"/>'
        '<circle cx="4" cy="19.5" r="1.6"/>'
        '<circle cx="9.5" cy="19.5" r="1.6"/>'
        '<circle cx="19.5" cy="19.5" r="1.6"/>'
        '<line x1="10.6" y1="6.8" x2="7.8" y2="10.7"/>'
        '<line x1="13.4" y1="6.8" x2="16.2" y2="10.7"/>'
        '<line x1="5.7" y1="14.3" x2="4.6" y2="17.9"/>'
        '<line x1="7.4" y1="14.3" x2="8.8" y2="17.9"/>'
        '<line x1="18.2" y1="14.3" x2="19" y2="17.9"/>'
    ),
    "bst": _svg(
        '<circle cx="12" cy="5.5" r="2.4"/>'
        '<circle cx="6" cy="16.5" r="2.2"/>'
        '<circle cx="18" cy="16.5" r="2.2"/>'
        '<line x1="10.6" y1="7.5" x2="7.2" y2="14.5"/>'
        '<line x1="13.4" y1="7.5" x2="16.8" y2="14.5"/>'
        '<polyline points="7.5 10.5 5.5 11.5 7.5 12.5"/>'
        '<polyline points="16.5 10.5 18.5 11.5 16.5 12.5"/>'
    ),
    "inorder": _svg(
        '<circle cx="12" cy="5.5" r="2"/>'
        '<circle cx="6" cy="14" r="2"/>'
        '<circle cx="18" cy="14" r="2"/>'
        '<line x1="10.7" y1="7.1" x2="7.3" y2="12.3"/>'
        '<line x1="13.3" y1="7.1" x2="16.7" y2="12.3"/>'
        '<path d="M5 18.5c2.2 1.8 4.4 1.6 7-1 2.2-2.2 4.6-2.2 7 0" stroke-dasharray="2.5 2"/>'
        '<polyline points="17.5 17.5 19.5 17.8 19.1 15.8"/>'
    ),
    "ordered-keys": _svg(
        '<rect x="3.5" y="15" width="3" height="5.5" rx="0.8"/>'
        '<rect x="8.5" y="12" width="3" height="8.5" rx="0.8"/>'
        '<rect x="13.5" y="9" width="3" height="11.5" rx="0.8"/>'
        '<rect x="18.5" y="5.5" width="3" height="15" rx="0.8"/>'
        '<path d="M4 11 16 3.5m0 0h-3m3 0v3"/>'
    ),
    "graph": _svg(
        '<circle cx="5.5" cy="6.5" r="2.2"/>'
        '<circle cx="18.5" cy="5.5" r="2.2"/>'
        '<circle cx="17.5" cy="18" r="2.2"/>'
        '<circle cx="6" cy="17.5" r="2.2"/>'
        '<line x1="7.7" y1="6.3" x2="16.3" y2="5.7"/>'
        '<line x1="18.3" y1="7.7" x2="17.7" y2="15.8"/>'
        '<line x1="8.2" y1="17.6" x2="15.3" y2="17.9"/>'
        '<line x1="5.7" y1="8.7" x2="5.9" y2="15.3"/>'
        '<line x1="7.2" y1="8.1" x2="15.8" y2="16.4"/>'
    ),
    "adjacency": _svg(
        '<rect x="3" y="4" width="4" height="4" rx="0.9"/>'
        '<rect x="3" y="10" width="4" height="4" rx="0.9"/>'
        '<rect x="3" y="16" width="4" height="4" rx="0.9"/>'
        '<line x1="7" y1="6" x2="11" y2="6"/>'
        '<circle cx="13" cy="6" r="1.7"/>'
        '<line x1="14.7" y1="6" x2="17.8" y2="6"/>'
        '<circle cx="19.5" cy="6" r="1.7"/>'
        '<line x1="7" y1="12" x2="11" y2="12"/>'
        '<circle cx="13" cy="12" r="1.7"/>'
        '<line x1="7" y1="18" x2="11" y2="18"/>'
        '<circle cx="13" cy="18" r="1.7"/>'
        '<line x1="14.7" y1="18" x2="17.8" y2="18"/>'
        '<circle cx="19.5" cy="18" r="1.7"/>'
    ),
    "bfs": _svg(
        '<circle cx="5.5" cy="12" r="2.2" fill="currentColor" stroke="none"/>'
        '<path d="M10.5 7.5a6.5 6.5 0 0 1 0 9"/>'
        '<path d="M14.5 4.8a10.5 10.5 0 0 1 0 14.4"/>'
        '<circle cx="12" cy="7.5" r="1.3"/>'
        '<circle cx="12" cy="16.5" r="1.3"/>'
        '<circle cx="18.2" cy="12" r="1.5"/>'
    ),
    "dfs": _svg(
        '<circle cx="6" cy="5" r="2"/>'
        '<path d="M6 7v11.5a1.5 1.5 0 0 0 3 0V11a2 2 0 0 1 4 0v8"/>'
        '<polyline points="11 17 13 19.5 15 17"/>'
        '<path d="M16 14.5c2.2-1.2 3-3.4 2.5-6.5" stroke-dasharray="2.2 2"/>'
        '<polyline points="16.8 9.2 18.4 7.5 20.1 9.1"/>'
    ),
    "insertion-sort": _svg(
        '<line x1="4.5" y1="20" x2="4.5" y2="14"/>'
        '<line x1="9" y1="20" x2="9" y2="11"/>'
        '<line x1="13.5" y1="20" x2="13.5" y2="8"/>'
        '<line x1="19" y1="20" x2="19" y2="12.5"/>'
        '<path d="M19 9.5C18.5 5 12 4.5 11.2 8.2"/>'
        '<polyline points="9.8 6.8 11.2 8.5 12.9 7.1"/>'
    ),
    "merge-sort": _svg(
        '<line x1="6" y1="4.5" x2="18" y2="4.5"/>'
        '<path d="M9.5 4.5 6 11.5"/>'
        '<path d="M14.5 4.5 18 11.5"/>'
        '<circle cx="6" cy="12" r="1.7"/>'
        '<circle cx="18" cy="12" r="1.7"/>'
        '<path d="M7.3 13.4 12 19.5 16.7 13.4"/>'
        '<polyline points="9.8 18 12 19.8 14.2 18"/>'
    ),
    "quick-sort": _svg(
        '<line x1="12" y1="3.5" x2="12" y2="20.5" stroke-dasharray="2.5 2"/>'
        '<polygon points="12 4 14.5 7 9.5 7" fill="currentColor" stroke="none"/>'
        '<path d="M8.5 12H3.5m0 0 2-2m-2 2 2 2"/>'
        '<path d="M15.5 12h5m0 0-2-2m2 2-2 2"/>'
        '<circle cx="6.5" cy="17.5" r="1.6"/>'
        '<circle cx="17.5" cy="17.5" r="1.6"/>'
    ),
    "stability": _svg(
        '<rect x="4" y="9" width="4.5" height="11" rx="1"/>'
        '<rect x="10" y="9" width="4.5" height="11" rx="1"/>'
        '<rect x="16" y="5" width="4" height="15" rx="1"/>'
        '<circle cx="6.25" cy="6" r="1.4"/>'
        '<rect x="11" y="4.8" width="2.5" height="2.5" rx="0.4"/>'
        '<path d="M6.25 14.5h6" stroke-dasharray="1.8 1.8"/>'
    ),
    "concept": _svg(
        '<polygon points="12 3 20 8 12 13 4 8"/>'
        '<polyline points="4 12.5 12 17.5 20 12.5"/>'
        '<polyline points="4 16.5 12 21.5 20 16.5"/>'
    ),
    "formula": _svg(
        '<polyline points="18 5 6 5 13 12 6 19 18 19"/>'
    ),
    "process": _svg(
        '<rect x="3" y="4.5" width="6" height="5" rx="1.2"/>'
        '<rect x="15" y="4.5" width="6" height="5" rx="1.2"/>'
        '<rect x="9" y="14.5" width="6" height="5" rx="1.2"/>'
        '<path d="M9 7h6m-1.5-1.5L15 7l-1.5 1.5"/>'
        '<path d="M18 9.5v2a3 3 0 0 1-3 3"/>'
        '<path d="M6 9.5v2a3 3 0 0 0 3 3"/>'
    ),
    "compare": _svg(
        '<line x1="12" y1="4" x2="12" y2="20"/>'
        '<line x1="5" y1="7.5" x2="19" y2="7.5"/>'
        '<path d="M5 7.5 3 13.5h4l-2-6Z"/>'
        '<path d="M19 7.5 17 13.5h4l-2-6Z"/>'
        '<line x1="8" y1="20" x2="16" y2="20"/>'
    ),
    "hierarchy": _svg(
        '<rect x="9" y="3.5" width="6" height="4" rx="1"/>'
        '<rect x="3.5" y="15.5" width="5" height="4.5" rx="1"/>'
        '<rect x="9.5" y="15.5" width="5" height="4.5" rx="1"/>'
        '<rect x="15.5" y="15.5" width="5" height="4.5" rx="1"/>'
        '<path d="M12 7.5v4M6 15.5v-4h12v4M12 11.5v4"/>'
    ),
    "search": _svg(
        '<circle cx="10.5" cy="10.5" r="6"/>'
        '<line x1="15.2" y1="15.2" x2="20" y2="20"/>'
        '<circle cx="10.5" cy="10.5" r="1.8"/>'
    ),
    "cycle": _svg(
        '<path d="M19 10a7 7 0 0 0-12.5-3.2"/>'
        '<polyline points="6.5 3.5 6.5 7 10 7"/>'
        '<path d="M5 14a7 7 0 0 0 12.5 3.2"/>'
        '<polyline points="17.5 20.5 17.5 17 14 17"/>'
    ),
    "code": _svg(
        '<polyline points="8 7 3 12 8 17"/>'
        '<polyline points="16 7 21 12 16 17"/>'
        '<line x1="14" y1="5" x2="10" y2="19"/>'
    ),
}

PRESET_ICON_KEYS: tuple[str, ...] = tuple(PRESET_ICONS.keys())

_PRESET_ALIASES: dict[str, str] = {
    "list": "linked-list",
    "linkedlist": "linked-list",
    "link-list": "linked-list",
    "tree": "binary-tree",
    "binary_tree": "binary-tree",
    "traversal": "inorder",
    "preorder": "inorder",
    "postorder": "inorder",
    "levelorder": "bfs",
    "ordered": "ordered-keys",
    "sorted": "ordered-keys",
    "insertion": "insertion-sort",
    "merge": "merge-sort",
    "quick": "quick-sort",
    "quicksort": "quick-sort",
    "mergesort": "merge-sort",
    "insertionsort": "insertion-sort",
    "sort": "ordered-keys",
    "math": "formula",
    "algorithm": "process",
    "flow": "process",
    "network": "graph",
}

_KEYWORD_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("array", ("array", "数组", "顺序表", "顺序存储", "下标")),
    ("linked-list", ("linked", "list", "链表", "链式", "指针", "前驱", "后继")),
    ("stack", ("stack", "栈", "lifo", "压栈", "出栈", "入栈")),
    ("queue", ("queue", "队列", "fifo", "队首", "队尾", "入队", "出队")),
    ("bst", ("bst", "二叉搜索树", "二叉查找树", "二叉排序树")),
    ("inorder", ("inorder", "preorder", "postorder", "traversal", "遍历", "前序", "中序", "后序", "先序")),
    ("ordered-keys", ("ordered", "有序", "升序", "降序", "单调")),
    ("binary-tree", ("binary-tree", "二叉树", "子树", "孩子兄弟", "双亲", "树与", "树的", "森林", "哈夫曼")),
    ("bfs", ("bfs", "广度优先", "层序", "层次遍历", "最短边")),
    ("dfs", ("dfs", "深度优先", "回溯", "递归")),
    ("adjacency", ("adjacency", "邻接表", "邻接矩阵", "关联矩阵")),
    ("graph", ("graph", "顶点", "有向图", "无向图", "连通", "网络", "图的基本", "拓扑", "最小生成树")),
    ("insertion-sort", ("insertion", "插入排序")),
    ("merge-sort", ("merge", "归并")),
    ("quick-sort", ("quick", "快速排序", "枢轴", "基准")),
    ("stability", ("stability", "稳定", "复杂度", "性能", "对比")),
    ("search", ("search", "查找", "二分", "检索", "哈希", "散列")),
    ("formula", ("formula", "公式", "定理", "证明", "函数", "方程", "积分", "微分", "概率")),
    ("code", ("code", "代码", "实现", "编程", "伪代码")),
    ("compare", ("compare", "比较", "区别", "差异", "权衡")),
    ("cycle", ("cycle", "循环", "迭代", "反馈", "状态机")),
    ("hierarchy", ("hierarchy", "层次", "架构", "分层", "体系", "分类")),
    ("process", ("process", "流程", "步骤", "算法", "调度", "管线")),
)


def normalize_icon_key(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    slug = re.sub(r"[^a-z0-9_-]+", "-", raw.strip().lower()).strip("-_")
    if not slug:
        return None
    if slug in PRESET_ICONS:
        return slug
    return _PRESET_ALIASES.get(slug)


def resolve_preset_icon(node_id: str, title: str, summary: str = "") -> str:
    direct = normalize_icon_key(node_id)
    if direct:
        return direct
    haystack = f"{node_id} {title} {summary}".lower()
    for icon_key, keywords in _KEYWORD_RULES:
        if any(keyword in haystack for keyword in keywords):
            return icon_key
    return "concept"


def _strip_ns(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _normalize_viewbox(raw: str | None) -> str:
    if not raw:
        return "0 0 24 24"
    parts = re.split(r"[\s,]+", raw.strip())
    if len(parts) != 4 or not all(_SAFE_NUMBER.match(item) for item in parts):
        return "0 0 24 24"
    nums = [float(item) for item in parts]
    if nums[2] <= 0 or nums[3] <= 0 or nums[2] > 256 or nums[3] > 256:
        return "0 0 24 24"
    formatted = [str(int(n)) if n.is_integer() else f"{n:g}" for n in nums]
    return " ".join(formatted)


def _sanitize_attr(name: str, value: str) -> str | None:
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 600:
        return None
    if name == "d":
        return cleaned if _SAFE_PATH_D.match(cleaned) else None
    if name == "points":
        return cleaned if _SAFE_POINTS.match(cleaned) else None
    if name in {"cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "stroke-width"}:
        return cleaned if _SAFE_NUMBER.match(cleaned) else None
    if name == "opacity":
        if not _SAFE_NUMBER.match(cleaned):
            return None
        num = float(cleaned)
        return cleaned if 0.0 <= num <= 1.0 else None
    if name == "stroke-linecap":
        return cleaned.lower() if cleaned.lower() in _SAFE_LINECAP else None
    if name == "stroke-linejoin":
        return cleaned.lower() if cleaned.lower() in _SAFE_LINEJOIN else None
    if name == "stroke-dasharray":
        return cleaned if _SAFE_DASHARRAY.match(cleaned) else None
    if name == "transform":
        return cleaned if _SAFE_TRANSFORM.match(cleaned) else None
    if name == "fill":
        return "none" if cleaned.lower() in {"none", "transparent"} else "currentColor"
    if name == "stroke":
        return "none" if cleaned.lower() in {"none", "transparent"} else "currentColor"
    return None


def sanitize_icon_svg(raw: object) -> str | None:
    """Validate and normalize a minimalist single-color SVG icon, returning None if unsafe or invalid."""
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text or len(text) > MAX_SVG_LENGTH or _UNSAFE_FRAGMENT.search(text):
        return None
    if "<svg" not in text.lower():
        return None
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return None
    if _strip_ns(root.tag) != "svg":
        return None

    view_box = _normalize_viewbox(root.attrib.get("viewBox") or root.attrib.get("viewbox"))
    clean_root = ET.Element(
        "svg",
        {
            "xmlns": "http://www.w3.org/2000/svg",
            "viewBox": view_box,
            "fill": "none",
            "stroke": "currentColor",
            "stroke-width": "1.75",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
        },
    )

    primitive_count = 0

    def copy_children(src: ET.Element, dst: ET.Element) -> bool:
        nonlocal primitive_count
        for child in src:
            if not isinstance(child.tag, str):
                continue
            tag = _strip_ns(child.tag)
            if tag not in _ALLOWED_TAGS:
                continue
            attrs: dict[str, str] = {}
            for attr_key, attr_val in child.attrib.items():
                key = _strip_ns(attr_key)
                if key not in _ALLOWED_ATTRS:
                    continue
                sanitized = _sanitize_attr(key, attr_val)
                if sanitized is not None:
                    attrs[key] = sanitized
            if tag == "g":
                group = ET.Element("g", attrs)
                if not copy_children(child, group):
                    return False
                if len(group):
                    dst.append(group)
            else:
                primitive_count += 1
                if primitive_count > MAX_PRIMITIVES:
                    return False
                if tag == "path" and "d" not in attrs:
                    continue
                dst.append(ET.Element(tag, attrs))
        return True

    if not copy_children(root, clean_root) or primitive_count == 0:
        return None

    serialized = ET.tostring(clean_root, encoding="unicode")
    return serialized if len(serialized) <= MAX_SVG_LENGTH else None


def resolve_node_icon(
    node_id: str,
    title: str,
    summary: str = "",
    icon: str | None = None,
    icon_svg: str | None = None,
) -> tuple[str, str]:
    """Return a guaranteed (preset_key, safe_svg) pair for any knowledge node."""
    preset = normalize_icon_key(icon) or resolve_preset_icon(node_id, title, summary)
    safe_svg = sanitize_icon_svg(icon_svg) or PRESET_ICONS[preset]
    return preset, safe_svg
