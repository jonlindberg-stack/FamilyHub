import { useCallback, useEffect, useState } from 'react'

export type InstallPlatform = 'ios' | 'android' | 'desktop'

export interface DeferredInstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function getInstallPlatform(userAgent: string, platform: string, maxTouchPoints: number): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'desktop'
}

export function isPwaInstalled(displayModeStandalone: boolean, iosStandalone: boolean): boolean {
  return displayModeStandalone || iosStandalone
}

export function listenForPwaInstallEvents(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  onPrompt: (event: DeferredInstallPrompt) => void,
  onInstalled: () => void,
): () => void {
  const handlePrompt = (event: Event) => {
    event.preventDefault()
    onPrompt(event as DeferredInstallPrompt)
  }
  const handleInstalled = () => onInstalled()
  target.addEventListener('beforeinstallprompt', handlePrompt)
  target.addEventListener('appinstalled', handleInstalled)
  return () => {
    target.removeEventListener('beforeinstallprompt', handlePrompt)
    target.removeEventListener('appinstalled', handleInstalled)
  }
}

export function usePwaInstall() {
  const [installPrompt, setInstallPrompt] = useState<DeferredInstallPrompt | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    setInstalled(isPwaInstalled(window.matchMedia('(display-mode: standalone)').matches, iosStandalone))
    return listenForPwaInstallEvents(window, setInstallPrompt, () => {
      setInstalled(true)
      setInstallPrompt(null)
    })
  }, [])

  const install = useCallback(async () => {
    if (!installPrompt) return false
    try {
      await installPrompt.prompt()
      const { outcome } = await installPrompt.userChoice
      setInstallPrompt(null)
      if (outcome === 'accepted') setInstalled(true)
      return outcome === 'accepted'
    } catch {
      setInstallPrompt(null)
      return false
    }
  }, [installPrompt])

  return { canInstall: Boolean(installPrompt) && !installed, installed, install }
}
