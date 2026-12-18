export type Category =
  | "Purifiers"
  | "Dispensers"
  | "Pumps"
  | "Filters"
  | "Spares"
  | "Accessories";

export type Product = {
  id: string;
  name: string;
  category: Category;
  description: string;
  price: number;
  dealerPrice: number;
  rating: number;
  reviews: number;
  stock: number;
  image: string;
  badge?: string;
  specs: string[];
};

const productGroups: Record<Category, string[]> = {
  Purifiers: [
    "Aura RO+UV Copper",
    "Nova Alkaline RO",
    "Zenith UV Protect",
    "Halo Smart RO",
    "PureMax RO+UF",
    "Astra Hot & Cold",
    "Elara Mineral Guard",
    "Neo Compact UV",
    "Hydra 9-Stage RO",
    "Prism Under-Counter RO",
  ],
  Dispensers: [
    "Glacier Tabletop",
    "Cascade Floor Standing",
    "Breeze Bottom Load",
    "Arctic Hot & Cold",
    "Oasis Mini Dispenser",
    "Frost 3-Tap Pro",
    "Ripple Countertop",
    "Polar Office Plus",
  ],
  Pumps: [
    "FlowPro 0.5 HP",
    "JetMax Booster Pump",
    "SilentFlow RO Pump",
    "AquaLift 1 HP",
    "MiniBoost 100 GPD",
    "HydroDrive 150 GPD",
    "PrimeJet Domestic",
    "PressurePro Smart Pump",
  ],
  Filters: [
    "Sediment Shield 10\"",
    "Carbon Block Plus",
    "UF Membrane Guard",
    "RO Membrane 100 GPD",
    "Mineral Balance Cartridge",
    "Alkaline Boost Filter",
    "Copper Charge Cartridge",
    "Pre-Filter Pro",
    "Post Carbon Fresh",
    "Annual Filter Care Kit",
  ],
  Spares: [
    "Inline TDS Control Valve",
    "High Pressure Switch",
    "Food-Grade Storage Tank",
    "RO Solenoid Valve",
    "UV Lamp 11W",
    "Low Pressure Switch",
    "RO Flow Control Valve",
    "Auto Flush Solenoid",
  ],
  Accessories: [
    "Steel Water Bottle 1L",
    "Digital TDS Meter",
    "Faucet Chrome Elite",
    "Quick Connect Pipe Kit",
    "Inlet Shutoff Valve",
    "Food-Grade Pipe Kit",
    "Steel Water Bottle 750ml",
    "Portable Water Tester",
  ],
};

const categoryData: Record<
  Category,
  { base: number; step: number; images: string[]; description: string; specs: string[] }
> = {
  Purifiers: {
    base: 7999,
    step: 1150,
    images: ["/products/purifier-white.webp", "/products/purifier-black.webp"],
    description: "Advanced purification with intelligent mineral retention for healthier everyday hydration.",
    specs: ["Free installation", "1 year warranty", "Smart filter alert"],
  },
  Dispensers: {
    base: 6499,
    step: 720,
    images: ["/products/dispenser-tabletop.webp", "/products/dispenser-floor.webp", "/products/dispenser-floor.webp", "/products/dispenser-tabletop.webp"],
    description: "Reliable hot, cold and ambient hydration designed for homes and busy workspaces.",
    specs: ["Child lock", "Energy efficient", "Stainless steel tank"],
  },
  Pumps: {
    base: 2199,
    step: 390,
    images: [1, 2, 2, 1, 2, 2, 1, 2].map(n => `/products/part-${n}.webp`),
    description: "Quiet, efficient water pressure built for consistent flow and dependable operation.",
    specs: ["Low-noise motor", "Copper winding", "Thermal protection"],
  },
  Filters: {
    base: 449,
    step: 175,
    images: [3, 4, 6, 5, 6, 6, 6, 3, 6, 7].map(n => `/products/part-${n}.webp`),
    description: "Certified replacement filtration for clean taste and dependable purifier performance.",
    specs: ["Food-grade material", "Easy fit", "Certified media"],
  },
  Spares: {
    base: 299,
    step: 210,
    images: [12, 9, 8, 10, 11, 9, 12, 10].map(n => `/products/part-${n}.webp`),
    description: "Genuine, quality-tested components engineered for a precise fit and longer life.",
    specs: ["Quality tested", "Universal fit", "Service support"],
  },
  Accessories: {
    base: 249,
    step: 160,
    images: [13, 14, 15, 16, 12, 16, 13, 14].map(n => `/products/part-${n}.webp`),
    description: "Thoughtful hydration accessories made for convenient, low-waste everyday use.",
    specs: ["BPA free", "Durable finish", "Easy to clean"],
  },
};

const badges = ["Best seller", "New", "Great value", undefined, undefined];

export const products: Product[] = (Object.entries(productGroups) as [Category, string[]][]).flatMap(
  ([category, names]) => {
    const details = categoryData[category];
    return names.map((name, index) => {
      const price = details.base + index * details.step;
      return {
        id: `${category.slice(0, 3).toLowerCase()}-${index + 1}`,
        name,
        category,
        description: details.description,
        price,
        dealerPrice: Math.round(price * (category === "Accessories" ? 0.76 : 0.72)),
        rating: Number((4.2 + ((index * 7) % 8) / 10).toFixed(1)),
        reviews: 42 + ((index * 67 + category.length * 13) % 480),
        stock: 8 + ((index * 11 + category.length) % 92),
        image: details.images[index % details.images.length],
        badge: badges[index % badges.length],
        specs: details.specs,
      };
    });
  },
);

export const categories = Object.keys(productGroups) as Category[];

export const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
