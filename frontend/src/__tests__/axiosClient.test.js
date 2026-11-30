import { describe, expect, it } from 'vitest'
import axios from 'axios'
import axiosClient from '../api/axiosClient'

describe('axiosClient request cancellation', () => {
  it('preserves cancellation errors instead of reporting a server connection failure', async () => {
    const cancellation = new axios.CanceledError('Request canceled')

    await expect(
      axiosClient.get('/test', {
        adapter: () => Promise.reject(cancellation),
      }),
    ).rejects.toBe(cancellation)
  })
})
