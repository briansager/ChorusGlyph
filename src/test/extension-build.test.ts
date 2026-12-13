import { describe, expect, it } from 'vitest'
import manifest from '../../extension/manifest.json'
import { APP_ORIGINS, MEDIA_ORIGINS } from '../domain/now-playing/browser-extension-protocol'
describe('browser extension manifest/build contract', () => {
  it('uses MV3 with exact media/app host grants and no broad API permissions', () => {
    expect(manifest.manifest_version).toBe(3)
    expect(manifest.permissions).toEqual([])
    expect([...manifest.host_permissions].sort()).toEqual([...MEDIA_ORIGINS,...APP_ORIGINS].map((origin) => origin + '/*').sort())
    expect(manifest.host_permissions).not.toContain('<all_urls>')
    expect('optional_host_permissions' in manifest).toBe(false)
  })
  it('defines only the packaged scripts, icons, popup, isolated top frames and a restrictive extension CSP', () => {
    expect(manifest.background.service_worker).toBe('background.js')
    expect(manifest.action.default_popup).toBe('popup.html')
    expect(manifest.icons).toEqual({
      '16': 'icons/icon-16.png',
      '32': 'icons/icon-32.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png',
    })
    expect(manifest.content_scripts.map((script) => script.js)).toEqual([['media-content.js'], ['chorus-content.js']])
    expect(manifest.content_security_policy.extension_pages).toBe("script-src 'self'; object-src 'none'; connect-src 'none'")
    expect('externally_connectable' in manifest).toBe(false)
    expect('web_accessible_resources' in manifest).toBe(false)
    for (const script of manifest.content_scripts) {
      expect(script.all_frames).toBe(false)
      expect(script.match_about_blank).toBe(false)
      expect('world' in script).toBe(false) // Chrome defaults to ISOLATED; never MAIN.
    }
  })
})
