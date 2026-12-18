import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.aquaflow.mobile",
  appName: "AquaFlow",
  webDir: "out",
  backgroundColor: "#f4f8fb",
  android: {
    backgroundColor: "#f4f8fb",
    allowMixedContent: false,
  },
};

export default config;
