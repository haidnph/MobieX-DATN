/**
 * Flatten a category list or nested tree into depth-first hierarchy order.
 * Supports both flat arrays (via `parent_id`) and nested tree arrays (via `children`).
 *
 * @param {Array} categories
 * @returns {Array}
 */
export function flattenCategoryTree(categories = []) {
  if (!Array.isArray(categories) || categories.length === 0) {
    return []
  }

  const sortNodes = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id
  const hasNestedChildren = categories.some((c) => Array.isArray(c?.children) && c.children.length > 0)

  const ordered = []
  const visited = new Set()

  if (hasNestedChildren) {
    const walkNested = (nodes, depth = 0) => {
      const sorted = [...nodes].sort(sortNodes)
      sorted.forEach((node) => {
        if (!node || visited.has(node.id)) return
        if (node.status === false || node.is_active === false) return
        visited.add(node.id)
        ordered.push({ ...node, _depth: depth })
        if (Array.isArray(node.children) && node.children.length > 0) {
          walkNested(node.children, depth + 1)
        }
      })
    }

    walkNested(categories, 0)
    return ordered
  }

  const childrenMap = {}
  categories.forEach((cat) => {
    if (!cat || cat.status === false || cat.is_active === false) return
    const pKey = cat.parent_id ?? 'root'
    if (!childrenMap[pKey]) childrenMap[pKey] = []
    childrenMap[pKey].push(cat)
  })

  Object.values(childrenMap).forEach((list) => list.sort(sortNodes))

  const walkFlat = (node, depth = 0) => {
    if (!node || visited.has(node.id)) return
    visited.add(node.id)
    ordered.push({ ...node, _depth: depth })
    const kids = childrenMap[node.id] || []
    kids.forEach((child) => walkFlat(child, depth + 1))
  }

  ;(childrenMap.root || []).forEach((rootNode) => walkFlat(rootNode, 0))
  categories.forEach((cat) => {
    if (cat && !visited.has(cat.id) && cat.status !== false && cat.is_active !== false) {
      walkFlat(cat, cat.parent_id ? 1 : 0)
    }
  })

  return ordered
}
