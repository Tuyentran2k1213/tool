export function studioDestination(tabUrl) {
  let url
  try {
    url = new URL(tabUrl)
  } catch {
    return null
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !['www.facebook.com', 'm.facebook.com', 'facebook.com'].includes(url.hostname)
  )
    return null
  const canonical = new URL(url.pathname, 'https://www.facebook.com')
  for (const key of ['v', 'id', 'story_fbid']) {
    const value = url.searchParams.get(key)
    if (value && /^[a-z0-9]+$/i.test(value)) canonical.searchParams.set(key, value)
  }
  if (
    !/^\/(?:reel\/\d+|[\w.]+\/(?:videos\/(?:pcb\.\d+\/)?\d+|posts\/\w+))\/?$/.test(url.pathname) &&
    !(/^\/watch\/?$/.test(url.pathname) && canonical.searchParams.has('v')) &&
    !(/^\/(?:story|permalink)\.php$/.test(url.pathname) && canonical.searchParams.has('story_fbid'))
  )
    return null
  return 'https://tool.allinonecr7.com/#facebook=' + encodeURIComponent(canonical.href)
}
