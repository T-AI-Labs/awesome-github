document.getElementById('theme').addEventListener('click', () => {
  const isDark = getComputedStyle(document.documentElement).colorScheme === 'dark'
  document.documentElement.dataset.theme = isDark ? 'light' : 'dark'
  try { localStorage.setItem('theme', document.documentElement.dataset.theme) } catch {}
})
