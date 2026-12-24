import React from 'react';

/** What stands beside the puzzle road, drawn for Freemium. Light falls from the upper left. */

type LandName = 'meadow' | 'autumn' | 'desert' | 'snow' | 'night';

export interface Land {
  name: LandName;
  /** Two shades that take turns, hill by hill. */
  ground: [string, string];
  /** The lit top of a hill. */
  edge: string;
}

export const LANDS: Land[] = [
  { name: 'meadow', ground: ['#5f9a45', '#568f3e'], edge: '#7ab558' },
  { name: 'autumn', ground: ['#b9803a', '#ad7532'], edge: '#d39a4e' },
  { name: 'desert', ground: ['#dcb06a', '#d3a45c'], edge: '#efcb8c' },
  { name: 'snow', ground: ['#c9dbe6', '#bdd1de'], edge: '#eef6fa' },
  { name: 'night', ground: ['#30536b', '#2a4a61'], edge: '#457089' },
];

const Shadow = ({ rx, ry = rx * 0.3, x = 6 }: { rx: number; ry?: number; x?: number }) => (
  <ellipse cx={x} cy="1" rx={rx} ry={ry} fill="rgba(0,0,0,0.2)" />
);

function LeafTree({ dark, mid, light }: { dark: string; mid: string; light: string }) {
  return (
    <>
      <Shadow rx={24} />
      <path d="M-5 0c2-8 2-16 1-26h8c-1 10-1 18 2 26z" fill="#6f4a2c" />
      <path d="M0-26h4c-1 10-1 18 2 26H1z" fill="#573820" />
      <path d="M-23-33c-7-13 2-26 13-26 4-13 24-13 28 0 12 1 17 16 8 26-7 9-19 6-25 5-9 4-20 3-24-5z" fill={dark} />
      <path d="M-22-36c-5-12 3-22 13-22 4-13 22-13 26-1 9 1 12 11 7 18-10 7-15 1-21 2-9 6-21 8-25 3z" fill={mid} />
      <path d="M-16-46c0-7 6-9 11-9 2-8 12-10 17-6-8 1-10 6-12 11-7-2-11 0-16 4z" fill={light} />
    </>
  );
}

function Pine({ dark, light, snow }: { dark: string; light: string; snow?: boolean }) {
  return (
    <>
      <Shadow rx={22} />
      <path d="M-4-12h8V0h-8z" fill="#5e3f27" />
      {[0, 1, 2].map((i) => {
        const y = -10 - i * 17;
        const w = 23 - i * 5;
        return (
          <g key={i}>
            <path d={`M0 ${y - 30}L${w} ${y}Q0 ${y + 8} ${-w} ${y}z`} fill={dark} />
            <path d={`M0 ${y - 30}L${w * 0.2} ${y + 3}Q${-w * 0.5} ${y + 4} ${-w} ${y}z`} fill={light} />
            {snow && <path d={`M0 ${y - 30}l${w * 0.55} 17q-5 5-8 0-4 6-7 1-5 4-${w * 0.55 - 15 + 15}-1z`} fill="#ffffff" />}
          </g>
        );
      })}
    </>
  );
}

const Bush = ({ dark, light, berry }: { dark: string; light: string; berry?: string }) => (
  <>
    <Shadow rx={18} />
    <path d="M-17 0c-6-9 2-16 8-14 3-9 16-9 19 0 8-1 12 8 7 14z" fill={dark} />
    <path d="M-14-5c-1-6 5-8 8-6 3-7 10-7 13-3-6 1-6 5-8 7-5-1-9-1-13 2z" fill={light} />
    {berry && [[-8, -4], [2, -9], [9, -4]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.2" fill={berry} />)}
  </>
);

const Rock = ({ dark, light, cap }: { dark: string; light: string; cap?: string }) => (
  <>
    <Shadow rx={19} />
    <path d="M-18 1l4-14 11-8 13 4 8 12-3 6z" fill={dark} />
    <path d="M-18 1l4-14 11-8 3 9-6 13z" fill={light} />
    {cap && <path d="M-14-13l11-8 13 4 4 6q-6 4-9-1-5 5-9 0-5 4-10-1z" fill={cap} />}
  </>
);

const Flowers = ({ colors }: { colors: string[] }) => (
  <>
    {[[-13, 0], [1, 5], [13, -3], [-2, -8]].map(([x, y], i) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <path d="M0 0v7" stroke="#3f7030" strokeWidth="2" />
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cy="-3.2" rx="2.1" ry="3" transform={`rotate(${a})`} fill={colors[i % colors.length]} />
        ))}
        <circle r="1.8" fill="#f2b632" />
      </g>
    ))}
  </>
);

const Pond = ({ rim, water, light, extra }: { rim: string; water: string; light: string; extra?: React.ReactNode }) => (
  <>
    <path d="M-38 0c-2-14 18-19 36-18 22 0 42 5 40 19-2 13-20 17-40 16-20 1-35-5-36-17z" fill={rim} />
    <path d="M-32 1c-1-10 16-14 30-13 18 0 34 4 33 13-1 10-16 12-32 12-17 0-30-3-31-12z" fill={water} />
    <path d="M-22-3c6-6 18-7 26-6M6 5c6 0 12-1 16-3" fill="none" stroke={light} strokeWidth="2.5" strokeLinecap="round" />
    {extra}
  </>
);

const Lily = (
  <>
    <path d="M-12 6a8 4 0 1 0 8-4z" fill="#5da644" />
    <circle cx="-13" cy="5" r="2.6" fill="#f6a6c1" />
  </>
);

const Cactus = () => (
  <>
    <Shadow rx={16} />
    <g fill="none" strokeLinecap="round">
      <path d="M0-3v-40M0-18h-13v-12M0-12h12v-14" stroke="#3f7d45" strokeWidth="11" />
      <path d="M-2-4v-38M-14-20v-9M11-15v-10" stroke="#63a35c" strokeWidth="3.5" />
    </g>
    <circle cx="1" cy="-49" r="4" fill="#ef7d8e" />
  </>
);

const Palm = () => (
  <>
    <Shadow rx={18} />
    <path d="M-5 0c0-18 2-32 9-46l5 2C4-31 3-16 4 0z" fill="#9c6b3c" />
    <path d="M-4-10l8 1M-3-20l8 2M0-31l7 3" stroke="#7b5230" strokeWidth="2" />
    <g fill="#4c8f45">
      <path d="M7-46c-9-9-22-8-29 2 10-3 19-2 29-2zM7-46c8-11 21-10 28-1-10-1-18 0-28 1z" />
      <path d="M7-46c-12-1-20 7-20 18 6-9 12-13 20-18zM7-46c12 0 19 8 18 19-5-9-10-14-18-19z" fill="#6bb054" />
      <path d="M7-46c-4-9 0-17 8-20 0 8-2 14-8 20z" />
    </g>
  </>
);

const Log = () => (
  <>
    <Shadow rx={24} ry={6} x={2} />
    <path d="M-18-13h34v14h-34a5 7 0 0 1 0-14z" fill="#7d5433" />
    <path d="M-18-13h34v5h-37z" fill="#97683f" />
    <ellipse cx="16" cy="-6" rx="5" ry="7" fill="#e0b985" />
    <ellipse cx="16" cy="-6" rx="2.4" ry="3.6" fill="none" stroke="#a9794a" strokeWidth="1.4" />
  </>
);

const Mushrooms = () => (
  <>
    <Shadow rx={15} ry={4} />
    {[[-6, 0, 1], [8, 3, 0.65]].map(([x, y, s]) => (
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
        <path d="M-4 0l1-12h6l1 12z" fill="#f4e8d2" />
        <path d="M-13-11c1-15 25-15 26 0q-13 5-26 0z" fill="#d5492f" />
        <g fill="#ffffff">
          <circle cx="-5" cy="-15" r="2.4" />
          <circle cx="4" cy="-18" r="2" />
          <circle cx="7" cy="-13" r="1.7" />
        </g>
      </g>
    ))}
  </>
);

const Snowman = () => (
  <>
    <Shadow rx={18} />
    <circle cy="-11" r="13" fill="#ffffff" />
    <path d="M4 1A13 13 0 0 0 8-21 17 17 0 0 1 4 1z" fill="#cfe0ea" />
    <circle cy="-31" r="9" fill="#ffffff" />
    <path d="M-9-25q9 5 18 0v4q-9 5-18 0z" fill="#d5492f" />
    <path d="M0-31l-10 2 10 1.500z" fill="#f08a2c" />
    <circle cx="-4" cy="-34" r="1.4" fill="#2b2b2b" />
    <circle cx="3" cy="-34" r="1.4" fill="#2b2b2b" />
    <circle cy="-13" r="1.5" fill="#2b2b2b" />
    <circle cy="-7" r="1.500" fill="#2b2b2b" />
  </>
);

const Lantern = () => (
  <>
    <circle cy="-36" r="24" fill="#ffd36b" opacity="0.16" />
    <circle cy="-36" r="14" fill="#ffd36b" opacity="0.22" />
    <Shadow rx={11} ry={4} x={2} />
    <path d="M-2.500 0v-28h5V0z" fill="#1c2f3d" />
    <path d="M-6-44h12l-2 16h-8z" fill="#ffd97a" />
    <path d="M-8-44l8-7 8 7zM-6-29h12v3H-6z" fill="#1c2f3d" />
  </>
);

/** Something to stand beside the road. `pick` (0 to 1) chooses it; big things only where there's room. */
export function scenery({ name }: Land, pick: number, roomy: boolean, size: number): React.ReactNode {
  const from = (big: React.ReactNode[], small: React.ReactNode[]) => {
    const all = roomy ? big : small;
    return all[Math.min(all.length - 1, Math.floor(pick * all.length))];
  };
  const oak = <LeafTree dark="#33682d" mid="#458439" light="#6aa950" />;
  const pine = <Pine dark="#2d6240" light="#3f7f4e" />;
  const body = {
    meadow: () =>
      from(
        [oak, oak, pine, <Pond rim="#8cab5a" water="#3f9fd0" light="#a5dbf3" extra={Lily} />],
        [<Bush dark="#36702f" light="#5a9b45" berry="#e8573f" />, <Flowers colors={['#ffffff', '#f7d14c', '#ef8fa6']} />, <Rock dark="#7f8a83" light="#a9b3ab" />],
      ),
    autumn: () =>
      from(
        [
          <LeafTree dark="#9c3f1f" mid="#c65a28" light="#ec8a43" />,
          <LeafTree dark="#a8761a" mid="#d69c2b" light="#f3c552" />,
          <Pine dark="#4c6237" light="#667d45" />,
          <Log />,
        ],
        [<Mushrooms />, <Bush dark="#8d4420" light="#bf6b33" />, <Rock dark="#7d7165" light="#a4978a" />],
      ),
    desert: () =>
      from(
        [<Palm />, <Cactus />, <Pond rim="#7fa653" water="#38a3b8" light="#a8e4ea" />],
        [<Cactus />, <Rock dark="#a8713f" light="#cb935a" />, <Bush dark="#8a8a45" light="#adaa5e" />],
      ),
    snow: () =>
      from(
        [<Pine dark="#2f6067" light="#417c80" snow />, <Pine dark="#2f6067" light="#417c80" snow />, <Pond rim="#eef6fa" water="#8cc7e2" light="#ffffff" />],
        [<Snowman />, <Rock dark="#768c9b" light="#9bb0bd" cap="#ffffff" />, <Bush dark="#a9c3d1" light="#ffffff" berry="#d5492f" />],
      ),
    night: () =>
      from(
        [<Pine dark="#173a45" light="#22505a" />, <LeafTree dark="#173a45" mid="#21505a" light="#34707a" />, <Pond rim="#24485c" water="#4d8fb3" light="#cfe9f5" />],
        [<Lantern />, <Lantern />, <Rock dark="#3d5a6c" light="#5b7d90" />, <Bush dark="#1b414c" light="#2e6470" />],
      ),
  }[name]();
  return <g transform={`scale(${size})`}>{body}</g>;
}

function Castle({ wall, shade, roof, window: glass }: { wall: string; shade: string; roof: string; window: string }) {
  const tower = (x: number, w: number, h: number) => (
    <g transform={`translate(${x} 0)`}>
      <path d={`M${-w / 2} 0v${-h}h${w}V0z`} fill={wall} />
      <path d={`M${w * 0.1} 0v${-h}h${w * 0.4}V0z`} fill={shade} />
      <path d={`M${-w / 2 - 4} ${-h}L0 ${-h - w * 1.35}L${w / 2 + 4} ${-h}z`} fill={roof} />
      <path d={`M0 ${-h - w * 1.35}L${w / 2 + 4} ${-h}H${w * 0.1}z`} fill="rgba(0,0,0,0.18)" />
      <path d={`M-3 ${-h + 20}v-7a3 3 0 0 1 6 0v7z`} fill={glass} />
    </g>
  );
  return (
    <>
      <ellipse cx="8" cy="0" rx="58" ry="12" fill="rgba(0,0,0,0.22)" />
      {tower(0, 26, 66)}
      <path d="M-32 2v-40h8v7h8v-7h9v7h8v-7h9v7h8v-7h8v7h6V2z" fill={wall} />
      <path d="M8 2v-33h4v-7h8v7h12V2z" fill={shade} />
      <path d="M-10 2v-15a10 10 0 0 1 20 0V2z" fill="#4a3424" />
      <path d="M-5 2v-23M0 2v-25M5 2v-23" stroke="#33231a" strokeWidth="1.500" />
      {tower(-36, 21, 46)}
      {tower(36, 21, 46)}
      <path d="M0-101v-15" stroke="#5c4a3a" strokeWidth="2" />
      <path d="M1-116l16 5-16 5z" fill="#f7c631" />
    </>
  );
}

/** The sight that marks a new land. */
export function Landmark({ land }: { land: Land }): React.ReactNode {
  switch (land.name) {
    case 'autumn':
      return (
        <>
          <ellipse cx="8" cy="0" rx="42" ry="10" fill="rgba(0,0,0,0.22)" />
          <path d="M-20 2l5-58h28l7 58z" fill="#eadcc3" />
          <path d="M4 2l-1-58h10l7 58z" fill="#c9b698" />
          <path d="M-20-54Q-1-88 19-54z" fill="#9c3f1f" />
          <path d="M-7 2v-15a7 7 0 0 1 14 0V2z" fill="#6b4527" />
          <g transform="translate(-1 -58) rotate(20)">
            {[0, 90, 180, 270].map((a) => (
              <g key={a} transform={`rotate(${a})`}>
                <path d="M0 0v-44" stroke="#5f3f26" strokeWidth="3" />
                <path d="M2-12h11v-31H2z" fill="#fff6e4" stroke="#b99b6f" strokeWidth="1.500" />
              </g>
            ))}
            <circle r="5" fill="#5f3f26" />
          </g>
        </>
      );
    case 'desert':
      return (
        <>
          <path d="M-54 6L-8-70 48 6z" fill="#e6bd78" />
          <path d="M-8-70L48 6H4z" fill="#b98a4b" />
          <path d="M-42-14h62M-30-34h32M-18-53h14" stroke="#c99f5e" strokeWidth="2" />
          <path d="M14 8l22-36L60 8z" fill="#edc888" />
          <path d="M36-28L60 8H40z" fill="#c29353" />
        </>
      );
    case 'snow':
      return (
        <>
          <path d="M-58 8L-14-84 26-20 38-38 62 8z" fill="#7d98aa" />
          <path d="M-14-84L26-20 38-38 62 8H4z" fill="#5f7c90" />
          <path d="M-14-84l-20 42 9-5 7 9 8-10 9 9 10-10 5 2z" fill="#ffffff" />
          <path d="M38-38L28-22l6 3 5-5 6 5 3-2z" fill="#ffffff" />
        </>
      );
    case 'night':
      return <Castle wall="#8fa5b5" shade="#6b8496" roof="#b4493c" window="#ffd97a" />;
    default:
      return <Castle wall="#e2dccd" shade="#bdb5a3" roof="#4f79b5" window="#4a3f33" />;
  }
}
