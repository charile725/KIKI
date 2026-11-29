import type { Product } from "./types.js";
// Authored demo design specifications; not measured inventory.
export const catalog: Product[] = [
  {
    "id": "cloud-blazer",
    "name": "雲感落肩西裝外套",
    "subtitle": "THE EVERYDAY BLAZER",
    "category": "外套",
    "price": 2480,
    "image": "/products/cloud-blazer.webp",
    "color": "燕麥灰",
    "color_hex": "#a49e92",
    "colors": [
      {
        "name": "燕麥灰",
        "hex": "#a49e92"
      },
      {
        "name": "墨黑",
        "hex": "#353733"
      }
    ],
    "fit": "微寬鬆",
    "tags": [
      "通勤",
      "上台報告",
      "韓系",
      "簡約",
      "外套"
    ],
    "material": "聚酯纖維 70%、嫘縈 30%",
    "description": "俐落的翻領線條，配上放鬆的落肩輪廓。從會議室到週末咖啡店，留一點空間給自己。",
    "sizes": [
      {
        "label": "S",
        "chest": 104,
        "length": 70,
        "stock": 8,
        "shoulder": 46,
        "sleeve": 53
      },
      {
        "label": "M",
        "chest": 110,
        "length": 73,
        "stock": 12,
        "shoulder": 48,
        "sleeve": 54
      },
      {
        "label": "L",
        "chest": 116,
        "length": 76,
        "stock": 6,
        "shoulder": 50,
        "sleeve": 55
      }
    ],
    "shoulder_style": "drop",
    "length_style": "long",
    "sleeve_type": "long"
  },
  {
    "id": "essential-tee",
    "name": "日常重磅棉 T-shirt",
    "subtitle": "LESS, BUT BETTER",
    "category": "上衣",
    "price": 890,
    "image": "/products/essential-tee.webp",
    "color": "奶油白",
    "color_hex": "#e9e4d6",
    "colors": [
      {
        "name": "奶油白",
        "hex": "#e9e4d6"
      },
      {
        "name": "石墨",
        "hex": "#585b54"
      }
    ],
    "fit": "微寬鬆",
    "tags": [
      "休閒",
      "韓系",
      "簡約",
      "棉",
      "上衣"
    ],
    "material": "棉 100%",
    "description": "選用紮實棉料，領口俐落挺實。每一天都能回歸的好質感基本款。",
    "sizes": [
      {
        "label": "S",
        "chest": 100,
        "length": 65,
        "stock": 15,
        "shoulder": 44,
        "sleeve": 20
      },
      {
        "label": "M",
        "chest": 106,
        "length": 68,
        "stock": 20,
        "shoulder": 46,
        "sleeve": 22
      },
      {
        "label": "L",
        "chest": 112,
        "length": 71,
        "stock": 10,
        "shoulder": 48,
        "sleeve": 24
      }
    ],
    "shoulder_style": "drop",
    "length_style": "regular",
    "sleeve_type": "short"
  },
  {
    "id": "sage-shirt",
    "name": "植感寬版襯衫",
    "subtitle": "A LITTLE ROOM TO BREATHE",
    "category": "上衣",
    "price": 1680,
    "image": "/products/sage-shirt.webp",
    "color": "鼠尾草綠",
    "color_hex": "#9da68d",
    "colors": [
      {
        "name": "鼠尾草綠",
        "hex": "#9da68d"
      },
      {
        "name": "霧藍",
        "hex": "#a4b9c0"
      }
    ],
    "fit": "Oversized",
    "tags": [
      "韓系",
      "襯衫",
      "休閒",
      "寬鬆",
      "上衣"
    ],
    "material": "棉 65%、亞麻 35%",
    "description": "輕盈透氣的棉麻交織，將自然的鬆弛感穿進日常。單穿與外搭都自在。",
    "sizes": [
      {
        "label": "S",
        "chest": 114,
        "length": 72,
        "stock": 9,
        "shoulder": 50,
        "sleeve": 50
      },
      {
        "label": "M",
        "chest": 122,
        "length": 76,
        "stock": 11,
        "shoulder": 54,
        "sleeve": 51
      },
      {
        "label": "L",
        "chest": 130,
        "length": 80,
        "stock": 0,
        "shoulder": 58,
        "sleeve": 52
      }
    ],
    "shoulder_style": "drop",
    "length_style": "long",
    "sleeve_type": "long"
  },
  {
    "id": "knit-cardigan",
    "name": "午後柔織開襟衫",
    "subtitle": "SOFT HOURS",
    "category": "針織",
    "price": 1980,
    "image": "/products/knit-cardigan.webp",
    "color": "可可棕",
    "color_hex": "#89705c",
    "colors": [
      {
        "name": "可可棕",
        "hex": "#89705c"
      },
      {
        "name": "奶油白",
        "hex": "#e4ddce"
      }
    ],
    "fit": "合身",
    "tags": [
      "針織",
      "約會",
      "通勤",
      "溫柔",
      "外套"
    ],
    "material": "棉 60%、嫘縈 40%",
    "description": "細緻的針織紋理與溫潤色調，為每個微涼午後增加一點溫度。",
    "sizes": [
      {
        "label": "S",
        "chest": 90,
        "length": 56,
        "stock": 6,
        "shoulder": 36,
        "sleeve": 56
      },
      {
        "label": "M",
        "chest": 96,
        "length": 59,
        "stock": 8,
        "shoulder": 38,
        "sleeve": 57
      },
      {
        "label": "L",
        "chest": 102,
        "length": 62,
        "stock": 4,
        "shoulder": 40,
        "sleeve": 58
      }
    ],
    "shoulder_style": "set-in",
    "length_style": "cropped",
    "sleeve_type": "long"
  },
  {
    "id": "midnight-jacket",
    "name": "城市機能短外套",
    "subtitle": "MOVE THROUGH THE CITY",
    "category": "外套",
    "price": 2980,
    "image": "/products/midnight-jacket.webp",
    "color": "午夜黑",
    "color_hex": "#343b39",
    "colors": [
      {
        "name": "午夜黑",
        "hex": "#343b39"
      },
      {
        "name": "岩灰",
        "hex": "#7b7d76"
      }
    ],
    "fit": "微寬鬆",
    "tags": [
      "機能",
      "街頭",
      "外套",
      "休閒",
      "簡約"
    ],
    "material": "尼龍 100%",
    "description": "輕量布面與實用大口袋，俐落短版讓城市步調更輕快。",
    "sizes": [
      {
        "label": "S",
        "chest": 108,
        "length": 62,
        "stock": 5,
        "shoulder": 47,
        "sleeve": 51
      },
      {
        "label": "M",
        "chest": 114,
        "length": 65,
        "stock": 7,
        "shoulder": 49,
        "sleeve": 52
      },
      {
        "label": "L",
        "chest": 120,
        "length": 68,
        "stock": 3,
        "shoulder": 51,
        "sleeve": 53
      }
    ],
    "shoulder_style": "drop",
    "length_style": "cropped",
    "sleeve_type": "long"
  },
  {
    "id": "stripe-knit",
    "name": "海岸條紋針織衫",
    "subtitle": "WEEKEND STATE OF MIND",
    "category": "針織",
    "price": 1580,
    "image": "/products/stripe-knit.webp",
    "color": "海鹽白",
    "color_hex": "#ded9cb",
    "colors": [
      {
        "name": "海鹽白",
        "hex": "#ded9cb"
      }
    ],
    "fit": "微寬鬆",
    "tags": [
      "針織",
      "條紋",
      "休閒",
      "韓系",
      "上衣"
    ],
    "material": "棉 80%、尼龍 20%",
    "description": "經典條紋搭配自然垂墜的輪廓，穿上就像開啟週末模式。",
    "sizes": [
      {
        "label": "S",
        "chest": 102,
        "length": 60,
        "stock": 8,
        "shoulder": 44,
        "sleeve": 52
      },
      {
        "label": "M",
        "chest": 108,
        "length": 63,
        "stock": 10,
        "shoulder": 46,
        "sleeve": 53
      },
      {
        "label": "L",
        "chest": 114,
        "length": 66,
        "stock": 5,
        "shoulder": 48,
        "sleeve": 54
      }
    ],
    "shoulder_style": "drop",
    "length_style": "regular",
    "sleeve_type": "long"
  },
  {
    "id": "sculpt-top",
    "name": "線條羅紋長袖上衣",
    "subtitle": "YOUR NATURAL LINES",
    "category": "上衣",
    "price": 1180,
    "image": "/products/sculpt-top.webp",
    "color": "霧岩灰",
    "color_hex": "#8b8b83",
    "colors": [
      {
        "name": "霧岩灰",
        "hex": "#8b8b83"
      },
      {
        "name": "墨黑",
        "hex": "#343633"
      }
    ],
    "fit": "貼身",
    "tags": [
      "合身",
      "貼身",
      "簡約",
      "約會",
      "上衣"
    ],
    "material": "棉 92%、彈性纖維 8%",
    "description": "柔軟的細羅紋，勾勒自然線條。簡潔圓領，是層次穿搭的起點。",
    "sizes": [
      {
        "label": "S",
        "chest": 78,
        "length": 54,
        "stock": 4,
        "shoulder": 34,
        "sleeve": 55
      },
      {
        "label": "M",
        "chest": 84,
        "length": 57,
        "stock": 6,
        "shoulder": 36,
        "sleeve": 56
      },
      {
        "label": "L",
        "chest": 90,
        "length": 60,
        "stock": 3,
        "shoulder": 38,
        "sleeve": 57
      }
    ],
    "shoulder_style": "set-in",
    "length_style": "cropped",
    "sleeve_type": "long",
    "fit_ease_adjustment": -12
  },
  {
    "id": "weekend-hoodie",
    "name": "週末空氣感帽 T",
    "subtitle": "OFF DUTY, ON STYLE",
    "category": "上衣",
    "price": 1880,
    "image": "/products/weekend-hoodie.webp",
    "color": "霧藍",
    "color_hex": "#9caeb4",
    "colors": [
      {
        "name": "霧藍",
        "hex": "#9caeb4"
      },
      {
        "name": "燕麥",
        "hex": "#c9bdab"
      }
    ],
    "fit": "Oversized",
    "tags": [
      "休閒",
      "街頭",
      "韓系",
      "寬鬆",
      "帽T",
      "上衣"
    ],
    "material": "棉 85%、聚酯纖維 15%",
    "description": "包覆感帽型與蓬鬆空氣層面料，在忙碌日常裡，保有自在節奏。",
    "sizes": [
      {
        "label": "S",
        "chest": 118,
        "length": 66,
        "stock": 8,
        "shoulder": 52,
        "sleeve": 50
      },
      {
        "label": "M",
        "chest": 126,
        "length": 70,
        "stock": 12,
        "shoulder": 56,
        "sleeve": 51
      },
      {
        "label": "L",
        "chest": 134,
        "length": 74,
        "stock": 4,
        "shoulder": 60,
        "sleeve": 52
      }
    ],
    "shoulder_style": "drop",
    "length_style": "regular",
    "sleeve_type": "long"
  }
];
