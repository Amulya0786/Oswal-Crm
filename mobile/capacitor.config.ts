import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAP_SERVER_URL || "https://oswal-service-ovg93.ondigitalocean.app/field";

const config: CapacitorConfig = {
  appId: "com.oswalpumps.field",
  appName: "Oswal Field",
  webDir: "www",
  server: {
    url: serverUrl,
    cleartext: false,
    androidScheme: "https",
  },
  plugins: {
    SplashScreen: { launchAutoHide: true, backgroundColor: "#02502f" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
