import { CalendarShapes, FocusShapes, JournalShapes, NotesShapes, TasksShapes } from "./section-icons";

/** Stands one of the section drawings on a point. They all end about 29 units down. */
function On({ x, y, scale, children }: Record<"x" | "y" | "scale", number> & React.PropsWithChildren) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) translate(-16 -29)`} strokeLinecap="round">
      {children}
    </g>
  );
}

function Lamp() {
  return (
    <>
      <path d="M1010 118 690 404h420z" className="fill-desk-light" />
      <path
        d="M1130 392V210L1040 104"
        fill="none"
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-art-pink"
      />
      <path d="M1084 404a46 18 0 0 1 92 0z" className="fill-art-pink-dark" />
      <path d="m962 112 70-66 44 46-40 60z" className="fill-art-pink" />
      <path d="m962 112 74 40-16-28z" className="fill-art-pink-dark" />
      <circle cx="1130" cy="210" r="13" className="fill-art-pink-dark" />
    </>
  );
}

function Books() {
  return (
    <>
      <rect x="96" y="368" width="210" height="36" rx="5" className="fill-art-green" />
      <rect x="110" y="334" width="180" height="34" rx="5" className="fill-art-pink" />
      <rect x="100" y="302" width="196" height="32" rx="5" className="fill-art-blue" />
      <path
        d="M124 368v36M136 334v34M122 302v32"
        strokeWidth="6"
        strokeOpacity=".55"
        className="stroke-art-white"
      />
    </>
  );
}

/** Every tool of the app as an object on one desk. A phone gets its own drawing without the lamp. */
export function Desk() {
  return (
    <>
      <svg aria-hidden viewBox="0 0 390 334" className="block w-full sm:hidden">
        <path d="M0 238h390v96H0z" className="fill-desk-wood" />
        <path d="M0 238h390v10H0z" className="fill-desk-edge" />
        <On x={74} y={240} scale={3.7}><CalendarShapes /></On>
        <On x={176} y={240} scale={4.7}><TasksShapes /></On>
        <On x={262} y={240} scale={3.4}><NotesShapes /></On>
        <On x={338} y={240} scale={2.9}><FocusShapes /></On>
        <On x={176} y={322} scale={2.9}><JournalShapes /></On>
      </svg>
      {/* The desk reaches both edges of a wide window, and the objects stay in the middle. */}
      <div className="relative hidden sm:block">
        <div className="absolute inset-x-0 bottom-0 h-[15.84%] bg-desk-wood" />
        <div className="absolute inset-x-0 bottom-[12.92%] h-[2.92%] bg-desk-edge" />
        <svg aria-hidden viewBox="0 0 1280 480" className="relative mx-auto block w-full max-w-7xl">
          <Lamp />
          <path d="M0 404h1280v76H0z" className="fill-desk-wood" />
          <path d="M0 404h1280v14H0z" className="fill-desk-edge" />
          <On x={198} y={320} scale={6.2}><JournalShapes /></On>
          <Books />
          <On x={418} y={404} scale={7.2}><CalendarShapes /></On>
          <On x={636} y={404} scale={9.4}><TasksShapes /></On>
          <On x={826} y={404} scale={6.6}><NotesShapes /></On>
          <On x={968} y={404} scale={5}><FocusShapes /></On>
        </svg>
      </div>
    </>
  );
}
