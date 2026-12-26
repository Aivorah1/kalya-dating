const paths = {
  camera: 'M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0a4 4 0 1 1 8 0',
  mic: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0ZM5 11a7 7 0 1 0 14 0M12 18v4M8 22h8',
  file: 'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6M9 16h5',
  Overview: 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z',
  Connect: 'M12 21L3 12C-2 5 7 0 12 6c5-6 14-1 9 6Z',
  Chats: 'M4 17a9 9 0 1 1 4 3L2 22Z M8 11h.1m4 0h.1m4 0h.1',
  AI: 'M10 4Q11 13 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 1v7m-3.5-3.5h7',
  Subscription: 'M3 6l5 5 4-8 4 8 5-5-2 12H5ZM6 21h12',
  Profile: 'M17 7a5 5 0 1 1-10 0a5 5 0 1 1 10 0ZM3 22a9 8 0 0 1 18 0',
  bell: 'M5 11a7 7 0 0 1 14 0v3l2 4H3l2-4ZM10 21q2 2 4 0M12 2v2',
  moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
  sun: 'M17 12a5 5 0 1 0-10 0a5 5 0 1 0 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  shield: 'M12 2l9 4v5q0 7-9 11Q3 18 3 11V6Z',
  phone: 'M4 3h5l1 5-3 2q2 5 7 7l2-3 5 1v5C13 24 0 11 4 3Z',
  video: 'M2 6h13v12H2ZM15 10l7-4v12l-7-4',
  send: 'M2 10L22 2l-8 20-3-9ZM11 13L22 2',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
