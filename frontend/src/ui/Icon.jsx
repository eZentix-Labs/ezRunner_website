// One stroke-icon set for the whole app (discovery + restaurant pages): same 24px grid, styled via the .ico class.
const PATHS = {
  home:    <path d="M4 11l8-6.5 8 6.5v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  menu:    <><rect x="4" y="4" width="6.5" height="6.5" rx="2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" /></>,
  orders:  <><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M9 8.5h6M9 12h6M9 15.5h4" /></>,
  offers:  <><path d="M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5L21 12l-9 9z" /><circle cx="8.5" cy="8.5" r="1.6" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6" /></>,
  bars:    <path d="M4 7h16M4 12h16M4 17h16" />,
  bag:     <path d="M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8" />,
  heart:   <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  search:  <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  filter:  <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  plus:    <path d="M12 5v14M5 12h14" />,
  arrow:   <path d="M5 12h14M13 6l6 6-6 6" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  back:    <path d="M15 6l-6 6 6 6" />,
  mic:     <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  stop:    <rect x="7" y="7" width="10" height="10" rx="2" />,
  star:<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  sun:     <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" /></>,
  moon:    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  pin:     <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></>,
  clock:   <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  bike:    <><circle cx="6" cy="16.5" r="3.2" /><circle cx="18" cy="16.5" r="3.2" /><path d="M6 16.5l3.5-7h5l3.5 7M9.5 9.5L8.5 7H6.5M14.5 9.5L13.5 7H12" /></>,
  tag:     <><path d="M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5L21 12l-9 9z" /><circle cx="8.5" cy="8.5" r="1.4" /></>,
  phone:   <path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z" />,
  mail:    <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="M4 7l8 6 8-6" /></>,
  globe:   <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5s-1.1 6.1-3.6 8.5c-2.5-2.4-3.6-5.2-3.6-8.5S9.5 5.900 12 3.5z" /></>,
  user:    <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6" /></>,
  close:   <path d="M6 6l12 12M18 6L6 18" />,
  check:   <path d="M5 12.5l4.5 4.5L19 7.5" />,
  flame:   <path d="M12 3c.5 3.5-3.5 5.5-3.5 9.5a3.5 3.5 0 0 0 7 0c0-1.5-.7-2.5-1.5-3.5.1 1.2-.5 2-1.5 2.5C13.5 9 13 6 12 3zM8 17.5a4.5 4.5 0 0 0 8 0" />,
  leaf:    <path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c2-4 5-7 9-9" />,
  store:   <><path d="M4 9l1.5-5h13L20 9M4 9v10.5h16V9M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3" /></>,
  info:    <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  down:    <path d="M6 9.5l6 6 6-6" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />,
  shield:  <path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z" />,
  headset: <><path d="M4.5 13v-1.5a7.5 7.5 0 0 1 15 0V13" /><rect x="3.5" y="12.5" width="4" height="6" rx="1.8" /><rect x="16.5" y="12.5" width="4" height="6" rx="1.8" /><path d="M18.5 18.5c0 1.5-2 2.5-5 2.5" /></>,
  warning: <><path d="M12 4l9 15.5H3z" /><path d="M12 10v4.5M12 17.5h.01" /></>,
  wifioff: <><path d="M3 3l18 18M5 10.5a10 10 0 0 1 4-2.2M19 10.5a10 10 0 0 0-5-2.5M8.5 14a5 5 0 0 1 3-1.3M15.5 14a5 5 0 0 0-1-.9M12 18h.01" /></>,
  plate:   <path d="M6 3v6a2 2 0 0 0 4 0V3M8 3v18M17 21V3c-2.3 1-3.7 3.6-3.7 7.2 0 1.6.9 2.8 3.7 2.8" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5" />,

};

export default function Icon({ name, className = "ico", ...rest }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...rest}>
      {PATHS[name] || PATHS.plate}
    </svg>
  );
}
