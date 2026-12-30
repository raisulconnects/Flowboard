import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import supabase from '../supabase.ts?raw'
import vercel from '../../vercel.json'

const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value

// The policy in vercel.json is written by hand, so these catch changes that would break the hosted site.
describe('hosted security policy', () => {
  it('allows the inline scripts in index.html', async () => {
    const scripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    expect(scripts.length).toBeGreaterThan(0)
    for (const [, code] of scripts) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.replace(/\r\n?/g, '\n')))
      expect(csp).toContain(`'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`)
    }
  })

  it('allows the default Supabase project', () => {
    expect(csp).toContain(/https:\/\/[a-z0-9]+\.supabase\.co/.exec(supabase)![0])
  })
})
