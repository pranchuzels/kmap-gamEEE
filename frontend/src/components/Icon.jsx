const paths = {
  refresh: 'M20 10a8 8 0 0 0-14-3L4 9m0-5v5h5M4 14a8 8 0 0 0 14 3l2-2m0 5v-5h-5',
  optimize: 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M9 16v4',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 6v5m0 3h.01',
  heart: 'M12 21 3.8 12.8C-2 6.9 6.1-1.3 12 5.2 17.9-1.3 26 6.9 20.2 12.8Z',
  trophy: 'M7 3h10v6a5 5 0 1 1-10 0z M7 5H3v2q0 5 5 5M17 5h4v2q0 5-5 5M12 14v6M7 21h10',
  book: 'M3 5q4-2 9 1 5-3 9-1v14q-4-2-9 1-5-3-9-1z M12 6v14',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  torus: 'M2.5 15a10 7.6 -17.5 1 0 19-6 10 7.6 -17.5 1 0-19 6Z M8 12.2a4.2 2.1 -17.5 1 0 8-2.5 4.2 2.1 -17.5 1 0-8 2.5Z M10 16.6c3 0 7-2 8.5-4.4',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  moon: 'M20.8 13.6A9 9 0 1 1 10.4 3.2a7.8 7.8 0 0 0 10.4 10.4Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  external: 'M14 4h6v6m0-6L10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  check: 'm5 12 4 4L19 6',
  x: 'M6 6l12 12M18 6 6 18',
  hint: 'M9 21h6M9 17v-1c0-2-4-3-4-7a7 7 0 1 1 14 0c0 4-4 5-4 7v1Z',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  clock: 'M20 13a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 13l3-3M10 2h4M12 2v3M19 5l-2 2',
  pencil: 'M15 5l4 4M4 20l4-1L21 6l-3-3L5 16Z',
  group: 'M8 4h8q5 0 5 5v6q0 5-5 5H8q-5 0-5-5V9q0-5 5-5ZM8 11v2m8-2v2',
  calendar: 'M3 6h18v15H3ZM3 10h18M8 3v5m8-5v5m-8 7h2m4 0h2',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  back: 'M20 12H4m6-6-6 6 6 6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',
}

export default function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
