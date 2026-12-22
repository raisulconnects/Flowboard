import type { Remote } from './sync'
import { supabase } from './supabase'

const table = () => supabase.from('boards')

export const remote: Remote = {
  async read(user) {
    const { data, error } = await table().select('data, version, updated_at').eq('user_id', user).maybeSingle()
    if (error) throw error
    return data
  },
  async insert(user, board) {
    const { error } = await table().insert({ user_id: user, data: board, version: 1 })
    if (error?.code === '23505') return false // another device got there first
    if (error) throw error
    return true
  },
  async update(user, board, version) {
    const { data, error } = await table()
      .update({ data: board, version: version + 1, updated_at: new Date().toISOString() })
      .eq('user_id', user).eq('version', version).select('version')
    if (error) throw error
    return data.length === 1
  },
}
