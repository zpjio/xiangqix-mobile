import React from "react";
import { View } from "@tarojs/components";

export interface LucideWeappProps {
  className?: string;
  size?: number | string;
  color?: string;
  fill?: string;
  strokeWidth?: number | string;
  style?: React.CSSProperties;
}

type IconNodeEntry = [string, Record<string, string | number>];

const ICON_NODES: Record<string, IconNodeEntry[]> = {
  "Activity": [
    [
      "path",
      {
        "d": "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
      }
    ]
  ],
  "AlertCircle": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "10"
      }
    ],
    [
      "line",
      {
        "x1": "12",
        "x2": "12",
        "y1": "8",
        "y2": "12"
      }
    ],
    [
      "line",
      {
        "x1": "12",
        "x2": "12.01",
        "y1": "16",
        "y2": "16"
      }
    ]
  ],
  "AlertTriangle": [
    [
      "path",
      {
        "d": "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
      }
    ],
    [
      "path",
      {
        "d": "M12 9v4"
      }
    ],
    [
      "path",
      {
        "d": "M12 17h.01"
      }
    ]
  ],
  "ArrowLeft": [
    [
      "path",
      {
        "d": "m12 19-7-7 7-7"
      }
    ],
    [
      "path",
      {
        "d": "M19 12H5"
      }
    ]
  ],
  "ArrowRight": [
    [
      "path",
      {
        "d": "M5 12h14"
      }
    ],
    [
      "path",
      {
        "d": "m12 5 7 7-7 7"
      }
    ]
  ],
  "ArrowUpDown": [
    [
      "path",
      {
        "d": "m21 16-4 4-4-4"
      }
    ],
    [
      "path",
      {
        "d": "M17 20V4"
      }
    ],
    [
      "path",
      {
        "d": "m3 8 4-4 4 4"
      }
    ],
    [
      "path",
      {
        "d": "M7 4v16"
      }
    ]
  ],
  "Award": [
    [
      "path",
      {
        "d": "m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "8",
        "r": "6"
      }
    ]
  ],
  "BarChart3": [
    [
      "path",
      {
        "d": "M3 3v16a2 2 0 0 0 2 2h16"
      }
    ],
    [
      "path",
      {
        "d": "M18 17V9"
      }
    ],
    [
      "path",
      {
        "d": "M13 17V5"
      }
    ],
    [
      "path",
      {
        "d": "M8 17v-3"
      }
    ]
  ],
  "BookMarked": [
    [
      "path",
      {
        "d": "M10 2v8l3-3 3 3V2"
      }
    ],
    [
      "path",
      {
        "d": "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"
      }
    ]
  ],
  "BookOpen": [
    [
      "path",
      {
        "d": "M12 7v14"
      }
    ],
    [
      "path",
      {
        "d": "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
      }
    ]
  ],
  "BookmarkPlus": [
    [
      "path",
      {
        "d": "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"
      }
    ],
    [
      "line",
      {
        "x1": "12",
        "x2": "12",
        "y1": "7",
        "y2": "13"
      }
    ],
    [
      "line",
      {
        "x1": "15",
        "x2": "9",
        "y1": "10",
        "y2": "10"
      }
    ]
  ],
  "Brain": [
    [
      "path",
      {
        "d": "M12 18V5"
      }
    ],
    [
      "path",
      {
        "d": "M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"
      }
    ],
    [
      "path",
      {
        "d": "M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5"
      }
    ],
    [
      "path",
      {
        "d": "M17.997 5.125a4 4 0 0 1 2.526 5.77"
      }
    ],
    [
      "path",
      {
        "d": "M18 18a4 4 0 0 0 2-7.464"
      }
    ],
    [
      "path",
      {
        "d": "M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517"
      }
    ],
    [
      "path",
      {
        "d": "M6 18a4 4 0 0 1-2-7.464"
      }
    ],
    [
      "path",
      {
        "d": "M6.003 5.125a4 4 0 0 0-2.526 5.77"
      }
    ]
  ],
  "CalendarCheck2": [
    [
      "path",
      {
        "d": "M8 2v4"
      }
    ],
    [
      "path",
      {
        "d": "M16 2v4"
      }
    ],
    [
      "path",
      {
        "d": "M21 14V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8"
      }
    ],
    [
      "path",
      {
        "d": "M3 10h18"
      }
    ],
    [
      "path",
      {
        "d": "m16 20 2 2 4-4"
      }
    ]
  ],
  "CalendarDays": [
    [
      "path",
      {
        "d": "M8 2v4"
      }
    ],
    [
      "path",
      {
        "d": "M16 2v4"
      }
    ],
    [
      "rect",
      {
        "width": "18",
        "height": "18",
        "x": "3",
        "y": "4",
        "rx": "2"
      }
    ],
    [
      "path",
      {
        "d": "M3 10h18"
      }
    ],
    [
      "path",
      {
        "d": "M8 14h.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 14h.01"
      }
    ],
    [
      "path",
      {
        "d": "M16 14h.01"
      }
    ],
    [
      "path",
      {
        "d": "M8 18h.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 18h.01"
      }
    ],
    [
      "path",
      {
        "d": "M16 18h.01"
      }
    ]
  ],
  "Camera": [
    [
      "path",
      {
        "d": "M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "13",
        "r": "3"
      }
    ]
  ],
  "Check": [
    [
      "path",
      {
        "d": "M20 6 9 17l-5-5"
      }
    ]
  ],
  "CheckCircle2": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "10"
      }
    ],
    [
      "path",
      {
        "d": "m9 12 2 2 4-4"
      }
    ]
  ],
  "ChevronDown": [
    [
      "path",
      {
        "d": "m6 9 6 6 6-6"
      }
    ]
  ],
  "ChevronLeft": [
    [
      "path",
      {
        "d": "m15 18-6-6 6-6"
      }
    ]
  ],
  "ChevronRight": [
    [
      "path",
      {
        "d": "m9 18 6-6-6-6"
      }
    ]
  ],
  "ChevronsLeft": [
    [
      "path",
      {
        "d": "m11 17-5-5 5-5"
      }
    ],
    [
      "path",
      {
        "d": "m18 17-5-5 5-5"
      }
    ]
  ],
  "ChevronsRight": [
    [
      "path",
      {
        "d": "m6 17 5-5-5-5"
      }
    ],
    [
      "path",
      {
        "d": "m13 17 5-5-5-5"
      }
    ]
  ],
  "Cloud": [
    [
      "path",
      {
        "d": "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"
      }
    ]
  ],
  "CloudOff": [
    [
      "path",
      {
        "d": "m2 2 20 20"
      }
    ],
    [
      "path",
      {
        "d": "M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193"
      }
    ],
    [
      "path",
      {
        "d": "M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"
      }
    ]
  ],
  "Coins": [
    [
      "circle",
      {
        "cx": "8",
        "cy": "8",
        "r": "6"
      }
    ],
    [
      "path",
      {
        "d": "M18.09 10.37A6 6 0 1 1 10.34 18"
      }
    ],
    [
      "path",
      {
        "d": "M7 6h1v4"
      }
    ],
    [
      "path",
      {
        "d": "m16.71 13.88.7.71-2.82 2.82"
      }
    ]
  ],
  "Compass": [
    [
      "path",
      {
        "d": "m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "10"
      }
    ]
  ],
  "Copy": [
    [
      "rect",
      {
        "width": "14",
        "height": "14",
        "x": "8",
        "y": "8",
        "rx": "2",
        "ry": "2"
      }
    ],
    [
      "path",
      {
        "d": "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"
      }
    ]
  ],
  "Cpu": [
    [
      "path",
      {
        "d": "M12 20v2"
      }
    ],
    [
      "path",
      {
        "d": "M12 2v2"
      }
    ],
    [
      "path",
      {
        "d": "M17 20v2"
      }
    ],
    [
      "path",
      {
        "d": "M17 2v2"
      }
    ],
    [
      "path",
      {
        "d": "M2 12h2"
      }
    ],
    [
      "path",
      {
        "d": "M2 17h2"
      }
    ],
    [
      "path",
      {
        "d": "M2 7h2"
      }
    ],
    [
      "path",
      {
        "d": "M20 12h2"
      }
    ],
    [
      "path",
      {
        "d": "M20 17h2"
      }
    ],
    [
      "path",
      {
        "d": "M20 7h2"
      }
    ],
    [
      "path",
      {
        "d": "M7 20v2"
      }
    ],
    [
      "path",
      {
        "d": "M7 2v2"
      }
    ],
    [
      "rect",
      {
        "x": "4",
        "y": "4",
        "width": "16",
        "height": "16",
        "rx": "2"
      }
    ],
    [
      "rect",
      {
        "x": "8",
        "y": "8",
        "width": "8",
        "height": "8",
        "rx": "1"
      }
    ]
  ],
  "Download": [
    [
      "path",
      {
        "d": "M12 15V3"
      }
    ],
    [
      "path",
      {
        "d": "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
      }
    ],
    [
      "path",
      {
        "d": "m7 10 5 5 5-5"
      }
    ]
  ],
  "Eraser": [
    [
      "path",
      {
        "d": "M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"
      }
    ],
    [
      "path",
      {
        "d": "m5.082 11.09 8.828 8.828"
      }
    ]
  ],
  "Eye": [
    [
      "path",
      {
        "d": "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "3"
      }
    ]
  ],
  "EyeOff": [
    [
      "path",
      {
        "d": "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"
      }
    ],
    [
      "path",
      {
        "d": "M14.084 14.158a3 3 0 0 1-4.242-4.242"
      }
    ],
    [
      "path",
      {
        "d": "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"
      }
    ],
    [
      "path",
      {
        "d": "m2 2 20 20"
      }
    ]
  ],
  "FileUp": [
    [
      "path",
      {
        "d": "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"
      }
    ],
    [
      "path",
      {
        "d": "M14 2v4a2 2 0 0 0 2 2h4"
      }
    ],
    [
      "path",
      {
        "d": "M12 12v6"
      }
    ],
    [
      "path",
      {
        "d": "m15 15-3-3-3 3"
      }
    ]
  ],
  "Film": [
    [
      "rect",
      {
        "width": "18",
        "height": "18",
        "x": "3",
        "y": "3",
        "rx": "2"
      }
    ],
    [
      "path",
      {
        "d": "M7 3v18"
      }
    ],
    [
      "path",
      {
        "d": "M3 7.5h4"
      }
    ],
    [
      "path",
      {
        "d": "M3 12h18"
      }
    ],
    [
      "path",
      {
        "d": "M3 16.5h4"
      }
    ],
    [
      "path",
      {
        "d": "M17 3v18"
      }
    ],
    [
      "path",
      {
        "d": "M17 7.5h4"
      }
    ],
    [
      "path",
      {
        "d": "M17 16.5h4"
      }
    ]
  ],
  "Flag": [
    [
      "path",
      {
        "d": "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"
      }
    ]
  ],
  "Flame": [
    [
      "path",
      {
        "d": "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"
      }
    ]
  ],
  "FlipHorizontal": [
    [
      "path",
      {
        "d": "M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3"
      }
    ],
    [
      "path",
      {
        "d": "M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3"
      }
    ],
    [
      "path",
      {
        "d": "M12 20v2"
      }
    ],
    [
      "path",
      {
        "d": "M12 14v2"
      }
    ],
    [
      "path",
      {
        "d": "M12 8v2"
      }
    ],
    [
      "path",
      {
        "d": "M12 2v2"
      }
    ]
  ],
  "FolderOpen": [
    [
      "path",
      {
        "d": "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"
      }
    ]
  ],
  "FolderPlus": [
    [
      "path",
      {
        "d": "M12 10v6"
      }
    ],
    [
      "path",
      {
        "d": "M9 13h6"
      }
    ],
    [
      "path",
      {
        "d": "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
      }
    ]
  ],
  "GitBranch": [
    [
      "line",
      {
        "x1": "6",
        "x2": "6",
        "y1": "3",
        "y2": "15"
      }
    ],
    [
      "circle",
      {
        "cx": "18",
        "cy": "6",
        "r": "3"
      }
    ],
    [
      "circle",
      {
        "cx": "6",
        "cy": "18",
        "r": "3"
      }
    ],
    [
      "path",
      {
        "d": "M18 9a9 9 0 0 1-9 9"
      }
    ]
  ],
  "GraduationCap": [
    [
      "path",
      {
        "d": "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"
      }
    ],
    [
      "path",
      {
        "d": "M22 10v6"
      }
    ],
    [
      "path",
      {
        "d": "M6 12.5V16a6 3 0 0 0 12 0v-3.5"
      }
    ]
  ],
  "Handshake": [
    [
      "path",
      {
        "d": "m11 17 2 2a1 1 0 1 0 3-3"
      }
    ],
    [
      "path",
      {
        "d": "m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"
      }
    ],
    [
      "path",
      {
        "d": "m21 3 1 11h-2"
      }
    ],
    [
      "path",
      {
        "d": "M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"
      }
    ],
    [
      "path",
      {
        "d": "M3 4h8"
      }
    ]
  ],
  "HardDriveDownload": [
    [
      "path",
      {
        "d": "M12 2v8"
      }
    ],
    [
      "path",
      {
        "d": "m16 6-4 4-4-4"
      }
    ],
    [
      "rect",
      {
        "width": "20",
        "height": "8",
        "x": "2",
        "y": "14",
        "rx": "2"
      }
    ],
    [
      "path",
      {
        "d": "M6 18h.01"
      }
    ],
    [
      "path",
      {
        "d": "M10 18h.01"
      }
    ]
  ],
  "Heart": [
    [
      "path",
      {
        "d": "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"
      }
    ]
  ],
  "HelpCircle": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "10"
      }
    ],
    [
      "path",
      {
        "d": "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"
      }
    ],
    [
      "path",
      {
        "d": "M12 17h.01"
      }
    ]
  ],
  "ImageDown": [
    [
      "path",
      {
        "d": "M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21"
      }
    ],
    [
      "path",
      {
        "d": "m14 19 3 3v-5.5"
      }
    ],
    [
      "path",
      {
        "d": "m17 22 3-3"
      }
    ],
    [
      "circle",
      {
        "cx": "9",
        "cy": "9",
        "r": "2"
      }
    ]
  ],
  "KeyRound": [
    [
      "path",
      {
        "d": "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"
      }
    ],
    [
      "circle",
      {
        "cx": "16.5",
        "cy": "7.5",
        "r": ".5",
        "fill": "currentColor"
      }
    ]
  ],
  "Laptop": [
    [
      "path",
      {
        "d": "M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z"
      }
    ],
    [
      "path",
      {
        "d": "M20.054 15.987H3.946"
      }
    ]
  ],
  "Lightbulb": [
    [
      "path",
      {
        "d": "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"
      }
    ],
    [
      "path",
      {
        "d": "M9 18h6"
      }
    ],
    [
      "path",
      {
        "d": "M10 22h4"
      }
    ]
  ],
  "Link2": [
    [
      "path",
      {
        "d": "M9 17H7A5 5 0 0 1 7 7h2"
      }
    ],
    [
      "path",
      {
        "d": "M15 7h2a5 5 0 1 1 0 10h-2"
      }
    ],
    [
      "line",
      {
        "x1": "8",
        "x2": "16",
        "y1": "12",
        "y2": "12"
      }
    ]
  ],
  "ListOrdered": [
    [
      "path",
      {
        "d": "M11 5h10"
      }
    ],
    [
      "path",
      {
        "d": "M11 12h10"
      }
    ],
    [
      "path",
      {
        "d": "M11 19h10"
      }
    ],
    [
      "path",
      {
        "d": "M4 4h1v5"
      }
    ],
    [
      "path",
      {
        "d": "M4 9h2"
      }
    ],
    [
      "path",
      {
        "d": "M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02"
      }
    ]
  ],
  "Loader2": [
    [
      "path",
      {
        "d": "M21 12a9 9 0 1 1-6.219-8.56"
      }
    ]
  ],
  "Lock": [
    [
      "rect",
      {
        "width": "18",
        "height": "11",
        "x": "3",
        "y": "11",
        "rx": "2",
        "ry": "2"
      }
    ],
    [
      "path",
      {
        "d": "M7 11V7a5 5 0 0 1 10 0v4"
      }
    ]
  ],
  "LogOut": [
    [
      "path",
      {
        "d": "m16 17 5-5-5-5"
      }
    ],
    [
      "path",
      {
        "d": "M21 12H9"
      }
    ],
    [
      "path",
      {
        "d": "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
      }
    ]
  ],
  "Mail": [
    [
      "path",
      {
        "d": "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"
      }
    ],
    [
      "rect",
      {
        "x": "2",
        "y": "4",
        "width": "20",
        "height": "16",
        "rx": "2"
      }
    ]
  ],
  "Maximize2": [
    [
      "path",
      {
        "d": "M15 3h6v6"
      }
    ],
    [
      "path",
      {
        "d": "m21 3-7 7"
      }
    ],
    [
      "path",
      {
        "d": "m3 21 7-7"
      }
    ],
    [
      "path",
      {
        "d": "M9 21H3v-6"
      }
    ]
  ],
  "MessageSquarePlus": [
    [
      "path",
      {
        "d": "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"
      }
    ],
    [
      "path",
      {
        "d": "M12 8v6"
      }
    ],
    [
      "path",
      {
        "d": "M9 11h6"
      }
    ]
  ],
  "MessageSquareQuote": [
    [
      "path",
      {
        "d": "M14 14a2 2 0 0 0 2-2V8h-2"
      }
    ],
    [
      "path",
      {
        "d": "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"
      }
    ],
    [
      "path",
      {
        "d": "M8 14a2 2 0 0 0 2-2V8H8"
      }
    ]
  ],
  "Minimize2": [
    [
      "path",
      {
        "d": "m14 10 7-7"
      }
    ],
    [
      "path",
      {
        "d": "M20 10h-6V4"
      }
    ],
    [
      "path",
      {
        "d": "m3 21 7-7"
      }
    ],
    [
      "path",
      {
        "d": "M4 14h6v6"
      }
    ]
  ],
  "Monitor": [
    [
      "rect",
      {
        "width": "20",
        "height": "14",
        "x": "2",
        "y": "3",
        "rx": "2"
      }
    ],
    [
      "line",
      {
        "x1": "8",
        "x2": "16",
        "y1": "21",
        "y2": "21"
      }
    ],
    [
      "line",
      {
        "x1": "12",
        "x2": "12",
        "y1": "17",
        "y2": "21"
      }
    ]
  ],
  "Moon": [
    [
      "path",
      {
        "d": "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"
      }
    ]
  ],
  "MoreHorizontal": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "1"
      }
    ],
    [
      "circle",
      {
        "cx": "19",
        "cy": "12",
        "r": "1"
      }
    ],
    [
      "circle",
      {
        "cx": "5",
        "cy": "12",
        "r": "1"
      }
    ]
  ],
  "Pause": [
    [
      "rect",
      {
        "x": "14",
        "y": "3",
        "width": "5",
        "height": "18",
        "rx": "1"
      }
    ],
    [
      "rect",
      {
        "x": "5",
        "y": "3",
        "width": "5",
        "height": "18",
        "rx": "1"
      }
    ]
  ],
  "PenTool": [
    [
      "path",
      {
        "d": "M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"
      }
    ],
    [
      "path",
      {
        "d": "m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"
      }
    ],
    [
      "path",
      {
        "d": "m2.3 2.3 7.286 7.286"
      }
    ],
    [
      "circle",
      {
        "cx": "11",
        "cy": "11",
        "r": "2"
      }
    ]
  ],
  "Pencil": [
    [
      "path",
      {
        "d": "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
      }
    ],
    [
      "path",
      {
        "d": "m15 5 4 4"
      }
    ]
  ],
  "Play": [
    [
      "path",
      {
        "d": "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"
      }
    ]
  ],
  "QrCode": [
    [
      "rect",
      {
        "width": "5",
        "height": "5",
        "x": "3",
        "y": "3",
        "rx": "1"
      }
    ],
    [
      "rect",
      {
        "width": "5",
        "height": "5",
        "x": "16",
        "y": "3",
        "rx": "1"
      }
    ],
    [
      "rect",
      {
        "width": "5",
        "height": "5",
        "x": "3",
        "y": "16",
        "rx": "1"
      }
    ],
    [
      "path",
      {
        "d": "M21 16h-3a2 2 0 0 0-2 2v3"
      }
    ],
    [
      "path",
      {
        "d": "M21 21v.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 7v3a2 2 0 0 1-2 2H7"
      }
    ],
    [
      "path",
      {
        "d": "M3 12h.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 3h.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 16v.01"
      }
    ],
    [
      "path",
      {
        "d": "M16 12h1"
      }
    ],
    [
      "path",
      {
        "d": "M21 12v.01"
      }
    ],
    [
      "path",
      {
        "d": "M12 21v-1"
      }
    ]
  ],
  "Radar": [
    [
      "path",
      {
        "d": "M19.07 4.93A10 10 0 0 0 6.99 3.34"
      }
    ],
    [
      "path",
      {
        "d": "M4 6h.01"
      }
    ],
    [
      "path",
      {
        "d": "M2.29 9.62A10 10 0 1 0 21.31 8.35"
      }
    ],
    [
      "path",
      {
        "d": "M16.24 7.76A6 6 0 1 0 8.23 16.67"
      }
    ],
    [
      "path",
      {
        "d": "M12 18h.01"
      }
    ],
    [
      "path",
      {
        "d": "M17.99 11.66A6 6 0 0 1 15.77 16.67"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "2"
      }
    ],
    [
      "path",
      {
        "d": "m13.41 10.59 5.66-5.66"
      }
    ]
  ],
  "RefreshCw": [
    [
      "path",
      {
        "d": "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"
      }
    ],
    [
      "path",
      {
        "d": "M21 3v5h-5"
      }
    ],
    [
      "path",
      {
        "d": "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"
      }
    ],
    [
      "path",
      {
        "d": "M8 16H3v5"
      }
    ]
  ],
  "RotateCcw": [
    [
      "path",
      {
        "d": "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"
      }
    ],
    [
      "path",
      {
        "d": "M3 3v5h5"
      }
    ]
  ],
  "Search": [
    [
      "path",
      {
        "d": "m21 21-4.34-4.34"
      }
    ],
    [
      "circle",
      {
        "cx": "11",
        "cy": "11",
        "r": "8"
      }
    ]
  ],
  "Settings": [
    [
      "path",
      {
        "d": "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "3"
      }
    ]
  ],
  "Share2": [
    [
      "circle",
      {
        "cx": "18",
        "cy": "5",
        "r": "3"
      }
    ],
    [
      "circle",
      {
        "cx": "6",
        "cy": "12",
        "r": "3"
      }
    ],
    [
      "circle",
      {
        "cx": "18",
        "cy": "19",
        "r": "3"
      }
    ],
    [
      "line",
      {
        "x1": "8.59",
        "x2": "15.42",
        "y1": "13.51",
        "y2": "17.49"
      }
    ],
    [
      "line",
      {
        "x1": "15.41",
        "x2": "8.59",
        "y1": "6.51",
        "y2": "10.49"
      }
    ]
  ],
  "Shield": [
    [
      "path",
      {
        "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
      }
    ]
  ],
  "ShieldCheck": [
    [
      "path",
      {
        "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
      }
    ],
    [
      "path",
      {
        "d": "m9 12 2 2 4-4"
      }
    ]
  ],
  "Shuffle": [
    [
      "path",
      {
        "d": "m18 14 4 4-4 4"
      }
    ],
    [
      "path",
      {
        "d": "m18 2 4 4-4 4"
      }
    ],
    [
      "path",
      {
        "d": "M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"
      }
    ],
    [
      "path",
      {
        "d": "M2 6h1.972a4 4 0 0 1 3.6 2.2"
      }
    ],
    [
      "path",
      {
        "d": "M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"
      }
    ]
  ],
  "Sliders": [
    [
      "path",
      {
        "d": "M10 8h4"
      }
    ],
    [
      "path",
      {
        "d": "M12 21v-9"
      }
    ],
    [
      "path",
      {
        "d": "M12 8V3"
      }
    ],
    [
      "path",
      {
        "d": "M17 16h4"
      }
    ],
    [
      "path",
      {
        "d": "M19 12V3"
      }
    ],
    [
      "path",
      {
        "d": "M19 21v-5"
      }
    ],
    [
      "path",
      {
        "d": "M3 14h4"
      }
    ],
    [
      "path",
      {
        "d": "M5 10V3"
      }
    ],
    [
      "path",
      {
        "d": "M5 21v-7"
      }
    ]
  ],
  "SlidersHorizontal": [
    [
      "path",
      {
        "d": "M10 5H3"
      }
    ],
    [
      "path",
      {
        "d": "M12 19H3"
      }
    ],
    [
      "path",
      {
        "d": "M14 3v4"
      }
    ],
    [
      "path",
      {
        "d": "M16 17v4"
      }
    ],
    [
      "path",
      {
        "d": "M21 12h-9"
      }
    ],
    [
      "path",
      {
        "d": "M21 19h-5"
      }
    ],
    [
      "path",
      {
        "d": "M21 5h-7"
      }
    ],
    [
      "path",
      {
        "d": "M8 10v4"
      }
    ],
    [
      "path",
      {
        "d": "M8 12H3"
      }
    ]
  ],
  "Smartphone": [
    [
      "rect",
      {
        "width": "14",
        "height": "20",
        "x": "5",
        "y": "2",
        "rx": "2",
        "ry": "2"
      }
    ],
    [
      "path",
      {
        "d": "M12 18h.01"
      }
    ]
  ],
  "Sparkles": [
    [
      "path",
      {
        "d": "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"
      }
    ],
    [
      "path",
      {
        "d": "M20 2v4"
      }
    ],
    [
      "path",
      {
        "d": "M22 4h-4"
      }
    ],
    [
      "circle",
      {
        "cx": "4",
        "cy": "20",
        "r": "2"
      }
    ]
  ],
  "Star": [
    [
      "path",
      {
        "d": "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"
      }
    ]
  ],
  "Sun": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "4"
      }
    ],
    [
      "path",
      {
        "d": "M12 2v2"
      }
    ],
    [
      "path",
      {
        "d": "M12 20v2"
      }
    ],
    [
      "path",
      {
        "d": "m4.93 4.93 1.41 1.41"
      }
    ],
    [
      "path",
      {
        "d": "m17.66 17.66 1.41 1.41"
      }
    ],
    [
      "path",
      {
        "d": "M2 12h2"
      }
    ],
    [
      "path",
      {
        "d": "M20 12h2"
      }
    ],
    [
      "path",
      {
        "d": "m6.34 17.66-1.41 1.41"
      }
    ],
    [
      "path",
      {
        "d": "m19.07 4.93-1.41 1.41"
      }
    ]
  ],
  "Swords": [
    [
      "polyline",
      {
        "points": "14.5 17.5 3 6 3 3 6 3 17.5 14.5"
      }
    ],
    [
      "line",
      {
        "x1": "13",
        "x2": "19",
        "y1": "19",
        "y2": "13"
      }
    ],
    [
      "line",
      {
        "x1": "16",
        "x2": "20",
        "y1": "16",
        "y2": "20"
      }
    ],
    [
      "line",
      {
        "x1": "19",
        "x2": "21",
        "y1": "21",
        "y2": "19"
      }
    ],
    [
      "polyline",
      {
        "points": "14.5 6.5 18 3 21 3 21 6 17.5 9.5"
      }
    ],
    [
      "line",
      {
        "x1": "5",
        "x2": "9",
        "y1": "14",
        "y2": "18"
      }
    ],
    [
      "line",
      {
        "x1": "7",
        "x2": "4",
        "y1": "17",
        "y2": "20"
      }
    ],
    [
      "line",
      {
        "x1": "3",
        "x2": "5",
        "y1": "19",
        "y2": "21"
      }
    ]
  ],
  "Target": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "10"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "6"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "12",
        "r": "2"
      }
    ]
  ],
  "Trash2": [
    [
      "path",
      {
        "d": "M10 11v6"
      }
    ],
    [
      "path",
      {
        "d": "M14 11v6"
      }
    ],
    [
      "path",
      {
        "d": "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"
      }
    ],
    [
      "path",
      {
        "d": "M3 6h18"
      }
    ],
    [
      "path",
      {
        "d": "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
      }
    ]
  ],
  "Trophy": [
    [
      "path",
      {
        "d": "M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978"
      }
    ],
    [
      "path",
      {
        "d": "M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978"
      }
    ],
    [
      "path",
      {
        "d": "M18 9h1.5a1 1 0 0 0 0-5H18"
      }
    ],
    [
      "path",
      {
        "d": "M4 22h16"
      }
    ],
    [
      "path",
      {
        "d": "M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"
      }
    ],
    [
      "path",
      {
        "d": "M6 9H4.5a1 1 0 0 1 0-5H6"
      }
    ]
  ],
  "Undo2": [
    [
      "path",
      {
        "d": "M9 14 4 9l5-5"
      }
    ],
    [
      "path",
      {
        "d": "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"
      }
    ]
  ],
  "User": [
    [
      "path",
      {
        "d": "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "7",
        "r": "4"
      }
    ]
  ],
  "UserCheck": [
    [
      "path",
      {
        "d": "m16 11 2 2 4-4"
      }
    ],
    [
      "path",
      {
        "d": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
      }
    ],
    [
      "circle",
      {
        "cx": "9",
        "cy": "7",
        "r": "4"
      }
    ]
  ],
  "Volume2": [
    [
      "path",
      {
        "d": "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"
      }
    ],
    [
      "path",
      {
        "d": "M16 9a5 5 0 0 1 0 6"
      }
    ],
    [
      "path",
      {
        "d": "M19.364 18.364a9 9 0 0 0 0-12.728"
      }
    ]
  ],
  "X": [
    [
      "path",
      {
        "d": "M18 6 6 18"
      }
    ],
    [
      "path",
      {
        "d": "m6 6 12 12"
      }
    ]
  ],
  "Zap": [
    [
      "path",
      {
        "d": "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"
      }
    ]
  ],
  "ChevronUp": [
    ["path", { "d": "m18 15-6-6-6 6" }]
  ],
  "ClipboardPaste": [
    ["path", { "d": "M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z" }],
    ["path", { "d": "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2" }],
    ["path", { "d": "M11 14h10" }],
    ["path", { "d": "m17 10 4 4-4 4" }]
  ],
  "FileText": [
    ["path", { "d": "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" }],
    ["path", { "d": "M14 2v4a2 2 0 0 0 2 2h4" }],
    ["path", { "d": "M10 9H8" }],
    ["path", { "d": "M16 13H8" }],
    ["path", { "d": "M16 17H8" }]
  ],
  "Folder": [
    ["path", { "d": "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }]
  ],
  "Plus": [
    ["path", { "d": "M5 12h14" }],
    ["path", { "d": "M12 5v14" }]
  ],
  "ShieldAlert": [
    ["path", { "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }],
    ["path", { "d": "M12 8v4" }],
    ["path", { "d": "M12 16h.01" }]
  ],
  "XCircle": [
    ["circle", { "cx": "12", "cy": "12", "r": "10" }],
    ["path", { "d": "m15 9-6 6" }],
    ["path", { "d": "m9 9 6 6" }]
  ]
};

const SVG_MASK_CACHE = new Map<string, string>();

function renderSvgMaskUri(
  name: string,
  nodes: IconNodeEntry[],
  strokeWidth: number,
  filled: boolean
): string {
  const cacheKey = `${name}|${strokeWidth}|${filled ? 1 : 0}`;
  const cached = SVG_MASK_CACHE.get(cacheKey);
  if (cached) return cached;
  const inner = nodes
    .map(([tag, attrs]) => {
      const attrStr = Object.entries(attrs)
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(" ");
      return `<${tag} ${attrStr} />`;
    })
    .join("");
  const fillVal = filled ? "#000" : "none";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${fillVal}" stroke="#000" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  SVG_MASK_CACHE.set(cacheKey, uri);
  return uri;
}

function makeWeappIcon(name: string): React.FC<LucideWeappProps> {
  const nodes = ICON_NODES[name] || [];
  const IconComp: React.FC<LucideWeappProps> = React.memo(({
    className = "",
    size,
    color,
    fill,
    strokeWidth = 2,
    style,
  }) => {
    const sw = typeof strokeWidth === "string" ? Number(strokeWidth) || 2 : strokeWidth;
    const isFilled = Boolean((fill && fill !== "none") || /\bfill-current\b|\bfill-\[/.test(className));
    const maskUri = renderSvgMaskUri(name, nodes, sw, isFilled);
    const pxSize = size ? (typeof size === "number" ? `${size}px` : size) : undefined;
    const hasTailwindWidth = /\bw-/.test(className);
    const hasTailwindHeight = /\bh-/.test(className);
    const sizeStyle: React.CSSProperties = {
      ...(pxSize ? { width: pxSize, height: pxSize } : {}),
      ...(!pxSize && !hasTailwindWidth ? { width: "1em" } : {}),
      ...(!pxSize && !hasTailwindHeight ? { height: "1em" } : {}),
    };
    const maskValue = `url("${maskUri}")`;
    const mergedStyle = {
      ...sizeStyle,
      backgroundColor: "currentColor",
      WebkitMaskImage: maskValue,
      maskImage: maskValue,
      WebkitMaskSize: "contain",
      maskSize: "contain",
      WebkitMaskRepeat: "no-repeat",
      maskRepeat: "no-repeat",
      WebkitMaskPosition: "center",
      maskPosition: "center",
      ...(color && color !== "currentColor" ? { color } : {}),
      ...style,
    } as React.CSSProperties;
    return (
      <View
        className={`inline-block shrink-0 align-middle ${className}`}
        style={mergedStyle}
      />
    );
  });
  IconComp.displayName = name;
  return IconComp;
}

export const Activity = makeWeappIcon("Activity");
export const AlertCircle = makeWeappIcon("AlertCircle");
export const AlertTriangle = makeWeappIcon("AlertTriangle");
export const ArrowLeft = makeWeappIcon("ArrowLeft");
export const ArrowRight = makeWeappIcon("ArrowRight");
export const ArrowUpDown = makeWeappIcon("ArrowUpDown");
export const Award = makeWeappIcon("Award");
export const BarChart3 = makeWeappIcon("BarChart3");
export const BookMarked = makeWeappIcon("BookMarked");
export const BookOpen = makeWeappIcon("BookOpen");
export const BookmarkPlus = makeWeappIcon("BookmarkPlus");
export const Brain = makeWeappIcon("Brain");
export const CalendarCheck2 = makeWeappIcon("CalendarCheck2");
export const CalendarDays = makeWeappIcon("CalendarDays");
export const Camera = makeWeappIcon("Camera");
export const ClipboardPaste = makeWeappIcon("ClipboardPaste");
export const Check = makeWeappIcon("Check");
export const CheckCircle2 = makeWeappIcon("CheckCircle2");
export const ChevronDown = makeWeappIcon("ChevronDown");
export const ChevronUp = makeWeappIcon("ChevronUp");
export const ChevronLeft = makeWeappIcon("ChevronLeft");
export const ChevronRight = makeWeappIcon("ChevronRight");
export const ChevronsLeft = makeWeappIcon("ChevronsLeft");
export const ChevronsRight = makeWeappIcon("ChevronsRight");
export const Cloud = makeWeappIcon("Cloud");
export const CloudOff = makeWeappIcon("CloudOff");
export const Coins = makeWeappIcon("Coins");
export const Compass = makeWeappIcon("Compass");
export const Copy = makeWeappIcon("Copy");
export const Cpu = makeWeappIcon("Cpu");
export const Download = makeWeappIcon("Download");
export const Eraser = makeWeappIcon("Eraser");
export const Eye = makeWeappIcon("Eye");
export const EyeOff = makeWeappIcon("EyeOff");
export const FileText = makeWeappIcon("FileText");
export const FileUp = makeWeappIcon("FileUp");
export const Film = makeWeappIcon("Film");
export const Flag = makeWeappIcon("Flag");
export const Flame = makeWeappIcon("Flame");
export const FlipHorizontal = makeWeappIcon("FlipHorizontal");
export const Folder = makeWeappIcon("Folder");
export const FolderOpen = makeWeappIcon("FolderOpen");
export const FolderPlus = makeWeappIcon("FolderPlus");
export const GitBranch = makeWeappIcon("GitBranch");
export const GraduationCap = makeWeappIcon("GraduationCap");
export const Handshake = makeWeappIcon("Handshake");
export const HardDriveDownload = makeWeappIcon("HardDriveDownload");
export const Heart = makeWeappIcon("Heart");
export const HelpCircle = makeWeappIcon("HelpCircle");
export const ImageDown = makeWeappIcon("ImageDown");
export const KeyRound = makeWeappIcon("KeyRound");
export const Laptop = makeWeappIcon("Laptop");
export const Lightbulb = makeWeappIcon("Lightbulb");
export const Link2 = makeWeappIcon("Link2");
export const ListOrdered = makeWeappIcon("ListOrdered");
export const Loader2 = makeWeappIcon("Loader2");
export const Lock = makeWeappIcon("Lock");
export const LogOut = makeWeappIcon("LogOut");
export const Mail = makeWeappIcon("Mail");
export const Maximize2 = makeWeappIcon("Maximize2");
export const MessageSquarePlus = makeWeappIcon("MessageSquarePlus");
export const MessageSquareQuote = makeWeappIcon("MessageSquareQuote");
export const Minimize2 = makeWeappIcon("Minimize2");
export const Monitor = makeWeappIcon("Monitor");
export const Moon = makeWeappIcon("Moon");
export const MoreHorizontal = makeWeappIcon("MoreHorizontal");
export const Pause = makeWeappIcon("Pause");
export const PenTool = makeWeappIcon("PenTool");
export const Pencil = makeWeappIcon("Pencil");
export const Play = makeWeappIcon("Play");
export const Plus = makeWeappIcon("Plus");
export const QrCode = makeWeappIcon("QrCode");
export const Radar = makeWeappIcon("Radar");
export const RefreshCw = makeWeappIcon("RefreshCw");
export const RotateCcw = makeWeappIcon("RotateCcw");
export const Search = makeWeappIcon("Search");
export const Settings = makeWeappIcon("Settings");
export const Share2 = makeWeappIcon("Share2");
export const Shield = makeWeappIcon("Shield");
export const ShieldAlert = makeWeappIcon("ShieldAlert");
export const ShieldCheck = makeWeappIcon("ShieldCheck");
export const Shuffle = makeWeappIcon("Shuffle");
export const Sliders = makeWeappIcon("Sliders");
export const SlidersHorizontal = makeWeappIcon("SlidersHorizontal");
export const Smartphone = makeWeappIcon("Smartphone");
export const Sparkles = makeWeappIcon("Sparkles");
export const Star = makeWeappIcon("Star");
export const Sun = makeWeappIcon("Sun");
export const Swords = makeWeappIcon("Swords");
export const Target = makeWeappIcon("Target");
export const Trash2 = makeWeappIcon("Trash2");
export const Trophy = makeWeappIcon("Trophy");
export const Undo2 = makeWeappIcon("Undo2");
export const User = makeWeappIcon("User");
export const UserCheck = makeWeappIcon("UserCheck");
export const Volume2 = makeWeappIcon("Volume2");
export const X = makeWeappIcon("X");
export const XCircle = makeWeappIcon("XCircle");
export const Zap = makeWeappIcon("Zap");
