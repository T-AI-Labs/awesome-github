const DEFAULT = 'ring'
const ICONS = [
  ['north-star', 'North star'],
  ['ring', 'Round avatar'],
  ['ears', 'Outline with ears'],
  ['pixels', 'Pixel pattern'],
  ['cat', 'Cat behind'],
  ['hexagon', 'Hexagon'],
  ['tile-rim', 'Tile with a rim'],
  ['online', 'Avatar with a status dot'],
  ['double-ring', 'Double ring'],
  ['segments', 'Segmented ring'],
  ['light', 'Light'],
  ['blue-disc', 'Blue disc'],
  ['blue-tile', 'Blue tile'],
  ['mono', 'Black and white'],
  ['bare', 'Star without a tile'],
  ['activity', 'Activity squares'],
  ['round-ears', 'Round avatar with ears'],
  ['branches', 'Branches'],
  ['commit', 'Commit on a branch'],
  ['compass', 'Compass'],
  ['orbit', 'Orbit'],
  ['shooting', 'Shooting star'],
  ['night-sky', 'Night sky'],
  ['profile', 'Profile picture'],
  ['round-profile', 'Round profile picture'],
  ['night-cat', 'Night cat'],
  ['facet-cat', 'Faceted cat'],
  ['facet-cat-tile', 'Faceted cat on a tile'],
  ['soft-cat', 'Soft cat'],
  ['wink-cat', 'Winking cat'],
  ['star-cat', 'Cat with a star'],
  ['sky-cat', 'Shooting star in a cat'],
  ['comet-cat', 'Cat as a shooting star'],
  ['ear-cat', 'Shooting star behind the ear'],
  ['watching-cat', 'Cat watching a shooting star'],
  ['eye-cat', 'Shooting star as an eye'],
  ['comet', 'Large shooting star']
]

const brand = document.querySelector('.brand img')
const tabIcon = document.querySelector('link[rel="icon"]')
const favicon = brand.getAttribute('src')
const fileOf = id => id === DEFAULT ? favicon : `icons/${id}.svg`

document.body.insertAdjacentHTML('beforeend', `<div class="icon-menu" id="icon-menu" popover role="group" aria-label="Icon">
  <p id="icon-name"></p>
  <div class="icon-grid">${ICONS.map(([id, name], index) => `<button type="button" data-icon="${id}" aria-label="${name}" title="${name}"><img src="${fileOf(id)}" width="40" height="40" alt="" loading="lazy">${index}</button>`).join('')}</div>
</div>`)

const menu = document.getElementById('icon-menu')

const show = id => {
  const index = ICONS.findIndex(([known]) => known === id)

  if (index < 0) return show(DEFAULT)
  brand.src = tabIcon.href = fileOf(id)
  document.getElementById('icon-name').textContent = `${index}: ${ICONS[index][1]}`
  for (const button of menu.querySelectorAll('button')) button.setAttribute('aria-pressed', button.dataset.icon === id)
}

menu.addEventListener('click', event => {
  const id = event.target.closest('button')?.dataset.icon

  if (!id) return
  show(id)
  try { localStorage.setItem('icon', id) } catch {}
})

let saved
try { saved = localStorage.getItem('icon') } catch {}
show(saved ?? DEFAULT)
