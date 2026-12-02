import type { OfferedPair } from "./opcsec";
import type { TaggedPoint } from "./semtags";

/**
 * The made-up scenes of units 7-7 and 8-8, shared by the views and by CALCS so `computed:` and
 * the test vectors use the same data.
 *
 * - 7-7: points of three buildings in one cloud DB. AHU-1's points keep their assignments
 *   (AHU-1.RA-T 還気温度, AHU-1.SA-T 給気温度, AHU-1.RA-RH 還気湿度); A館 is AHU-1's building in
 *   this unit. B館・C館・D館 and their machines are this unit's own. Markers are Project
 *   Haystack words (phIoT return・discharge, phScience humidity, Points: air temp sensor).
 * - 8-8: the pairs (policy ／ mode) an OPC UA server offers. Policy names are those of
 *   facility-point-gateway's config (OPC UA 1.04+ policies and Basic256Sha256).
 */

// ---------------------------------------------------------------- 7-7

const p = (site: string, name: string, markers: string): TaggedPoint => ({
  site,
  name,
  markers: markers.split(" "),
});

/** 予想: six points of three buildings, each with the markers written for it. */
export const SEM_PREDICT_POINTS: readonly TaggedPoint[] = [
  p("A館", "AHU-1.RA-T", "return air temp sensor"),
  p("A館", "AHU-1.SA-T", "discharge air temp sensor"),
  p("A館", "AHU-1.RA-RH", "return air humidity sensor"),
  p("B館", "北空調機 還気温度", "return air temp sensor"),
  p("B館", "北空調機 給気温度", "discharge air temp sensor"),
  p("C館", "AC-E.RAT", "return air temp sensor"),
];

/** 触る: three points without markers yet; `about` is the description in the building's list. */
export const SEM_TOUCH_POINTS: readonly (TaggedPoint & { about: string })[] = [
  { site: "A館", name: "AHU-1.RA-T", markers: [], about: "還気温度" },
  { site: "A館", name: "AHU-1.SA-T", markers: [], about: "給気温度" },
  { site: "B館", name: "北空調機 還気温度", markers: [], about: "還気温度" },
];

export const SEM_SETS: Readonly<Record<string, readonly TaggedPoint[]>> = {
  predict: SEM_PREDICT_POINTS,
  touch: SEM_TOUCH_POINTS,
};

// ---------------------------------------------------------------- 8-8

const pair = (policy: string, mode: OfferedPair["mode"]): OfferedPair => ({ policy, mode });

export const OPC_OFFERED: Readonly<Record<string, readonly OfferedPair[]>> = {
  a: [
    pair("None", "None"),
    pair("Basic256Sha256", "Sign"),
    pair("Basic256Sha256", "SignAndEncrypt"),
    pair("Aes256_Sha256_RsaPss", "Sign"),
    pair("Aes256_Sha256_RsaPss", "SignAndEncrypt"),
  ],
  b: [
    pair("None", "None"),
    pair("Basic256Sha256", "SignAndEncrypt"),
    pair("Aes256_Sha256_RsaPss", "Sign"),
    pair("Aes256_Sha256_RsaPss", "SignAndEncrypt"),
  ],
  h: [
    pair("None", "None"),
    pair("Basic256Sha256", "Sign"),
    pair("Aes128_Sha256_RsaOaep", "Sign"),
    pair("Aes256_Sha256_RsaPss", "Sign"),
    pair("Aes256_Sha256_RsaPss", "SignAndEncrypt"),
  ],
};
