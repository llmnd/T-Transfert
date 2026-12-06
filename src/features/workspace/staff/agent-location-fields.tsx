"use client";

import type { CountryCode } from "@/features/workspace/core";
import { useState } from "react";

const CITIES_BY_COUNTRY: Record<CountryCode, readonly string[]> = {
  SN: [
    "Dakar",
    "Pikine",
    "Guédiawaye",
    "Rufisque",
    "Thiès",
    "Mbour",
    "Touba",
    "Saint-Louis",
    "Diourbel",
    "Kaolack",
    "Fatick",
    "Kaffrine",
    "Kolda",
    "Louga",
    "Matam",
    "Sédhiou",
    "Tambacounda",
    "Ziguinchor",
    "Kédougou",
  ],
  TD: [
    "N'Djamena",
    "Abéché",
    "Amdjarass",
    "Am Timan",
    "Ati",
    "Bardaï",
    "Bongor",
    "Bol",
    "Doba",
    "Fada",
    "Faya-Largeau",
    "Biltine",
    "Goz Beïda",
    "Kélo",
    "Koumra",
    "Laï",
    "Mao",
    "Massakory",
    "Massenya",
    "Moundou",
    "Mongo",
    "Pala",
    "Sarh",
  ],
};

export function AgentLocationFields({
  defaultAddress = "",
  defaultCity,
  defaultCountry = "SN",
}: {
  defaultAddress?: string;
  defaultCity?: string | null;
  defaultCountry?: CountryCode;
}) {
  const [country, setCountry] = useState<CountryCode>(defaultCountry);
  const [city, setCity] = useState(defaultCity || CITIES_BY_COUNTRY[defaultCountry][0]);
  const cities = CITIES_BY_COUNTRY[country];
  const cityIsLegacy = !cities.includes(city);

  return (
    <>
      <label>
        Pays de résidence
        <select
          name="country_code"
          onChange={(event) => {
            const nextCountry = event.target.value === "TD" ? "TD" : "SN";
            setCountry(nextCountry);
            setCity(CITIES_BY_COUNTRY[nextCountry][0]);
          }}
          required
          value={country}
        >
          <option value="SN">Sénégal</option>
          <option value="TD">Tchad</option>
        </select>
      </label>
      <label>
        Ville de résidence
        <select
          autoComplete="address-level2"
          name="city"
          onChange={(event) => setCity(event.target.value)}
          required
          value={city}
        >
          {cityIsLegacy ? <option value={city}>{city} (ville actuelle)</option> : null}
          {cities.map((cityOption) => (
            <option key={cityOption} value={cityOption}>
              {cityOption}
            </option>
          ))}
        </select>
      </label>
      <label>
        Adresse détaillée
        <textarea
          autoComplete="street-address"
          defaultValue={defaultAddress}
          maxLength={255}
          minLength={3}
          name="address"
          placeholder="Quartier, rue, repère ou complément d’adresse"
          required
          rows={3}
        />
      </label>
    </>
  );
}
