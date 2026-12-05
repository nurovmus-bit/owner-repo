export function PanurtexLogo() {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#15803D" />
        <path
          d="M11 23V14.5C11 11.4624 13.4624 9 16.5 9C19.5376 9 22 11.4624 22 14.5C22 17.5376 19.5376 20 16.5 20H14"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M14.2 23V14.8C14.2 13.4745 15.2745 12.4 16.6 12.4C17.9255 12.4 19 13.4745 19 14.8C19 16.1255 17.9255 17.2 16.6 17.2"
          stroke="#BBF7D0"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-[16px] font-bold tracking-tight text-slate-900">
        Panurtex <span className="text-emerald-700">AI</span>
      </span>
    </div>
  );
}
