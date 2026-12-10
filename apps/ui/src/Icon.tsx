const paths = {
  play:'m7 4 14 8-14 8z',
  copy:'M8 8h12v13H8zM5 17H3V3h12v2',
  settings: 'M4 7h7m4 0h5M4 17h2m4 0h10M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  add: 'M12 5v14M5 12h14',
  folder: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  layers: 'm12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  chat: 'M20 14a3 3 0 0 1-3 3H9l-5 4V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3Z',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18m-9-9c5 5 5 13 0 18-5-5-5-13 0-18Z',
  panel: 'M3 5h18v14H3ZM15 5v14',
  menu: 'M3 5h18v14H3ZM9 5v14',
  terminal: 'm4 6 6 6-6 6m9 0h7',
  send: 'M12 19V5m-6 6 6-6 6 6',
  edit: 'm4 16 11-11 4 4L8 20H4Zm9-9 4 4',
  close: 'm6 6 12 12M18 6 6 18',
  branch: 'M6 8v8m0-3c6 0 11 0 11-5M8 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm0 14a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM19 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
} as const

export function Icon({name}: {name: keyof typeof paths}) {
  return <svg aria-hidden="true" focusable="false" className="icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
