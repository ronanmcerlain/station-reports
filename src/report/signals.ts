/** ComAp value GUIDs used by the monthly report. Confirmed on Garden Well and Paste Plant controllers. */
export const SIGNALS = {
  powerKw: "EE83E7E9-7453-4e64-A5CB-C8C093FB2A2F", // Generator P (kW)
  energyKwh: "4C214D52-3D75-11DF-8AA2-529056D89593", // Genset kWh (counter)
  fuelL: "08deb634-d0e1-4d38-b935-fb85f4d636f6", // Total Fuel Consumption (counter, L)
  runHours: "74200D25-93F2-4328-B1D6-1A08923AA499", // Running Hours (counter, h)
  starts: "80042f38-a6d4-4767-a730-b573e7a0dae0", // Num Starts (counter)
} as const;

export type SignalKey = keyof typeof SIGNALS;
