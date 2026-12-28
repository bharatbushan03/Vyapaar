// Different storefronts for the shop directory, with no requests for detail-page photography.
export function Facade({ shop }: { shop: string }) {
  const produce = shop === 'grocery';
  const local = shop === 'local';
  const large = shop === 'supermarket';
  const branches = shop === 'multi-location';
  return (
    <svg className="facade" viewBox="0 0 320 176" fill="none" aria-hidden="true">
      <ellipse cx="160" cy="161" rx="146" ry="9" fill="currentColor" opacity=".13" />
      {branches && (
        <>
          <path fill="#6687c4" d="M13 160V64h98v96zM209 160V50h98v110z" />
          <path fill="#f5da88" d="M23 147V89h57v58zM240 141V77h55v64z" />
          <path fill="#263f66" d="M8 56h108v21H8zM205 42h107v19H205z" />
        </>
      )}
      <circle cx="238" cy="43" r="29" fill="#ffcc63" />
      <g
        transform={
          large ? 'translate(-35,12) scale(1.22,.93)' : local ? 'translate(18,0) scale(.88,1)' : undefined
        }
      >
        <path d="M60 37H260V160H60Z" fill="#fff8e5" />
        <path d="M71 78h178v82H71z" fill="currentColor" />
        <path d="M78 85h109v57H78z" fill="#ffe2a2" />
        <path d="M198 85h44v75h-44z" fill="#bddcd3" />
        <path d="M220 85v75" stroke="currentColor" strokeWidth="3" />
        <path d="M215 91l-12 15m32-15-10 12" stroke="white" strokeWidth="3" />
        {produce ? (
          <>
            {Array.from({ length: 3 }, (_, i) => (
              <g key={i} transform={'translate(' + (79 + i * 36) + ',0)'}>
                {[6, 16, 26, 11, 21, 16].map((x, j) => (
                  <circle
                    key={j}
                    cx={x}
                    cy={116 - (j >= 3 ? 8 : 0) - (j === 5 ? 8 : 0)}
                    r={6}
                    fill={['#d64b35', '#529847', '#ed982a'][i]}
                  />
                ))}
                <path d="M0 118h34v21H0z" fill="#aa672b" />
                <path d="M3 124h28m-28 7h28" stroke="#ffba6c" strokeWidth="3" />
              </g>
            ))}
          </>
        ) : local ? (
          <>
            <path d="M95 95h11v9q23 18 0 36H95q-22-18 0-36z" fill="#de663d" />
            <path d="M128 118q-8 21 11 22h10q14-4 7-22Z" fill="#598983" />
            <path d="M166 96h9v10l6 8v26h-21v-26l6-8z" fill="#a84c37" />
          </>
        ) : (
          <>
            {[107, 133].map((y) => (
              <g key={y}>
                {Array.from({ length: 7 }, (_, i) => (
                  <rect
                    key={i}
                    x={84 + i * 14}
                    y={y - 13 - (i % 3) * 2}
                    width="10"
                    height={13 + (i % 3) * 2}
                    rx={large ? 1 : 4}
                    fill={['#dd6640', '#569b81', '#b89032', '#607bab'][i % 4]}
                  />
                ))}
                <path d={'M78 ' + y + 'h109'} stroke="currentColor" strokeWidth="3" />
              </g>
            ))}
          </>
        )}
        <rect x="59" y="24" width="202" height="25" rx="5" fill="currentColor" />
        {large ? (
          <path d="M54 51h212v19H54z" fill="#5989c5" />
        ) : (
          Array.from({ length: 10 }, (_, i) => {
            const x = 60 + 20 * i,
              y = 45 + 23 * i;
            return (
              <path
                key={i}
                d={'M' + x + ' 48h20L' + (y + 23) + ' 66v2a11.5 10 0 0 1-23 0v-2z'}
                fill={i % 2 ? '#fff9e5' : 'currentColor'}
              />
            );
          })
        )}
        <path d="M52 160h216" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </g>
      {!branches && (
        <g>
          <path d="M34 151v-50" stroke="currentColor" strokeWidth="5" />
          <ellipse cx="34" cy="103" rx="18" ry="29" fill="#578257" />
          <path d="M19 135h30l-5 26H24z" fill="#d67449" />
          <path d="M274 159l8-41h19l8 41" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" />
          <path d="M273 120h28l-6 36h-28z" fill="#f49c51" />
          <path d="M278 130h15m-17 7h13" stroke="#fff8e1" strokeWidth="3" />
        </g>
      )}
    </svg>
  );
}
