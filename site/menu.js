const menu = document.getElementById('site-menu')

// Some parts of the page keep their clicks to themselves, so this listens before they do.
document.addEventListener('click', event => { if (!event.target.closest('#site-menu summary')) menu.open = false }, true)
menu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menu.open) return
  menu.open = false
  menu.querySelector('summary').focus()
})
