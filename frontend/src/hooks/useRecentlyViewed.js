// src/hooks/useRecentlyViewed.js
// Tracks recently viewed products in localStorage with a max cap.

import { useCallback, useState } from 'react'

const KEY = 'mobiex_recently_viewed'
const MAX = 10

export function useRecentlyViewed() {
  const [viewed, setViewed] = useState(() => {
    try {
      const items = JSON.parse(localStorage.getItem(KEY) || '[]')
      return Array.isArray(items) ? items : []
    } catch {
      return []
    }
  })

  const addViewed = useCallback((product) => {
    setViewed(prev => {
      const filtered = prev.filter(p => p.id !== product.id);
      const next = [
        {
          id: product.id,
          name: product.name,
          slug: product.slug,
          price: product.price ?? product.min_price ?? product.base_price,
          primary_image: product.primary_image ?? product.thumbnail ?? product.primary_image_url ?? null,
        },
        ...filtered,
      ].slice(0, MAX);
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Keep the in-memory recently viewed list when storage is unavailable.
      }
      return next
    })
  }, [])

  return { viewed, addViewed }
}
