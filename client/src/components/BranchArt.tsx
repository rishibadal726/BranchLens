// Fine secondary veins are clipped to each leaf, with a very light paper grain.
const leaves = [
  {
    shape:
      'M1087 438 C1096 370 1042 370 1050 278 C1057 181 1191 89 1264 107 C1330 124 1279 234 1228 291 C1170 356 1102 337 1087 438Z',
    spine: 'M1087 438 Q1102 252 1268 115',
    veins: [
      'M1094 391 Q1090 347 1063 308',
      'M1103 351 Q1087 287 1102 194',
      'M1119 303 Q1130 243 1113 179',
      'M1147 251 Q1156 157 1179 127',
      'M1190 194 Q1195 152 1221 110',
      'M1101 355 Q1111 316 1227 291',
      'M1119 302 Q1144 269 1266 241',
      'M1147 251 Q1190 206 1289 185',
      'M1189 195 Q1220 157 1296 146',
      'M1227 155 Q1255 137 1291 129',
    ],
  },
  {
    shape:
      'M1006 719 C1004 641 987 661 922 626 C848 585 806 497 842 435 C865 392 971 432 1013 486 C1074 568 992 604 1006 719Z',
    spine: 'M1006 719 Q1009 538 856 425',
    veins: [
      'M1004 667 Q984 607 911 579',
      'M995 615 Q969 569 842 551',
      'M975 557 Q936 548 829 482',
      'M947 514 Q901 487 837 461',
      'M900 465 Q857 456 849 429',
      'M997 623 Q1020 565 987 467',
      'M978 565 Q967 521 946 435',
      'M949 518 Q943 472 903 420',
      'M910 478 Q900 442 868 417',
    ],
  },
  {
    shape:
      'M1103 795 C1174 741 1145 703 1208 637 C1270 571 1396 529 1472 580 C1503 602 1527 594 1546 617 C1488 592 1495 708 1399 748 C1234 817 1225 734 1148 771Z',
    spine: 'M1103 795 C1196 718 1319 649 1534 610',
    veins: [
      'M1159 754 Q1184 701 1266 591',
      'M1203 723 Q1245 648 1343 560',
      'M1259 692 Q1347 578 1406 557',
      'M1326 664 Q1374 593 1460 574',
      'M1393 641 Q1450 595 1494 592',
      'M1165 748 Q1235 742 1291 779',
      'M1205 721 Q1260 701 1353 772',
      'M1260 692 Q1310 737 1416 741',
      'M1328 663 Q1414 694 1479 684',
      'M1392 641 Q1449 656 1497 641',
    ],
  },
]

const shoots = [
  'M847 956 Q886 871 794 845',
  'M847 956 C903 840 831 870 808 803',
  'M848 955 C880 898 851 860 879 811',
  'M880 918 Q951 860 1100 922',
  'M949 885 Q1158 819 1202 925',
  'M1100 860 Q1254 896 1280 809',
  'M1144 866 Q1321 890 1366 809',
  'M1269 867 Q1306 867 1323 885',
  'M957 841 Q1018 745 935 711 T835 653',
  'M933 711 Q887 696 873 628',
  'M931 711 Q909 705 882 719',
  'M1002 759 C1049 685 1116 709 1107 629',
  'M1083 693 Q1122 652 1149 628',
  'M1045 594 Q1061 561 1141 523 T1222 485',
  'M1136 525 Q1185 502 1181 460',
  'M1065 548 C1076 409 1002 357 965 352',
  'M1041 420 Q988 353 1009 289',
  'M1041 417 Q1026 385 1036 355',
  'M1101 442 Q1157 381 1263 413 T1457 350',
  'M1195 402 Q1326 414 1315 322',
  'M1281 393 Q1336 348 1378 356',
  'M1258 412 Q1312 431 1326 486',
  'M1320 422 Q1380 421 1410 444',
  'M1212 332 Q1255 273 1234 217',
  'M1248 288 Q1297 239 1280 185',
  'M1313 233 Q1382 181 1368 121',
  'M1350 202 Q1410 129 1482 130',
  'M1391 162 Q1444 124 1450 93',
  'M1312 234 C1416 147 1525 227 1545 141',
  'M1429 189 C1481 185 1510 226 1536 234',
]

export function BranchArt() {
  return (
    <svg className="art" viewBox="625 0 960 992" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="leaf" x1="0" y1="1" x2=".9" y2=".24">
          <stop stopColor="#769e66" />
          <stop offset=".48" stopColor="#d5e3c6" />
          <stop offset="1" stopColor="#b7cba4" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency=".43" numOctaves="4" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <pattern
          id="cells"
          width="58"
          height="40"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-23)"
        >
          <path
            d="M0 0 Q8 11 22 9 T58 0 M0 24 Q12 12 22 27 T58 24 M22 9 Q12 11 22 27 L23 40 M42 6 Q47 19 42 29 M0 4 L8 18 L3 38"
            stroke="#476a40"
            strokeWidth=".45"
            opacity=".32"
          />
        </pattern>
      </defs>
      <g stroke="#98af8b" strokeWidth=".85" opacity=".74">
        <path d="M831 440 A300 300 0 0 1 1100 206 M1319 421 Q1420 456 1468 562 M1227 931 Q1362 843 1306 707" />
        <path
          strokeDasharray="11 8"
          d="M968 449 A234 234 0 0 1 1238 101 M640 928 Q812 621 1062 814 M1106 602 Q1296 470 1539 599 M1416 725 Q1475 815 1474 917"
        />
      </g>
      <g stroke="#114e39" strokeLinecap="round">
        {shoots.map((path, i) => (
          <g key={path}>
            <path d={path} strokeWidth="1.55" />
            <circle
              className="bud"
              style={{ animationDelay: (i % 7) * 0.16 + 's' }}
              cx={path.match(/[0-9]+/g)?.at(-2)}
              cy={path.split(' ').at(-1)}
              r="5"
              fill="#084d34"
            />
          </g>
        ))}
        <path
          d="M831 1000 C859 914 938 886 988 782 C1016 727 999 670 1045 594 C1084 529 1041 486 1129 414 C1202 355 1214 312 1262 274 Q1324 225 1356 195 M853 950 C917 858 1044 845 1147 866 M929 874 C990 784 1044 843 1139 767 M977 805 Q1054 654 1222 690 M1067 530 L1089 414 M1090 454 Q1123 394 1217 403"
          strokeWidth="3.3"
        />
      </g>
      {leaves.map(({ shape, spine, veins }, i) => (
        <g key={shape} className={'leaf l' + i}>
          <clipPath id={'leaf' + i}>
            <path d={shape} />
          </clipPath>
          <g clipPath={'url(#leaf' + i + ')'}>
            <path d={shape} fill="url(#leaf)" opacity=".86" />
            <path d={shape} fill="url(#cells)" />
            <path d={shape} filter="url(#grain)" opacity=".26" style={{ mixBlendMode: 'multiply' }} />
            {veins.map((v) => (
              <path key={v} d={v} stroke="#527849" strokeWidth=".85" opacity=".58" />
            ))}
            <path d={spine} stroke="#407045" strokeWidth="2.7" opacity=".78" />
          </g>
        </g>
      ))}
    </svg>
  )
}
