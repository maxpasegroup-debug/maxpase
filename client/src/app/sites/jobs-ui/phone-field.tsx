"use client";
import { TextField } from "@client/components/ui/form-fields";
import { fieldError } from "@client/components/ui/feedback";
import { Select, SelectItem } from "@client/components/ui/primitives";
import { useEffect, useRef, useState } from "react";
import { jobsPhoneInput } from "@server/services/auth/jobs-phone";
import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import styles from "./account.module.css";

const regionalIndicatorA = 0x1f1e6;
const countryCodes = getCountries().map(code => ({
  code,
  name: String(code),
  dial: "+" + getCountryCallingCode(code),
  flag: String.fromCodePoint(...Array.from(code, letter => regionalIndicatorA + letter.charCodeAt(0) - 65)),
}));

export function PhoneField({ prefix = "jobs", initialCountry = "IN", initialNumber = "" }: {
  prefix?: string;
  initialCountry?: string;
  initialNumber?: string;
}) {
  const [country, setCountry] = useState(initialCountry);
  const row = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  const [options, setOptions] = useState(countryCodes);
  useEffect(() => {
    setDialog(row.current?.closest<HTMLElement>('[role="dialog"],dialog') ?? null);
    const display = new Intl.DisplayNames(["en"], { type: "region" });
    setOptions(countryCodes.map(item => ({ ...item, name: display.of(item.code) ?? item.code }))
      .sort((a, b) => a.code === "IN" ? -1 : b.code === "IN" ? 1 : a.name.localeCompare(b.name, "en")));
  }, []);
  const selected = options.find(item => item.code === country);
  return <div className={styles.field}>
    <label id={prefix + "-label"} htmlFor={prefix + "-number"}>Mobile number</label>
    <div ref={row} className={styles.phoneRow}>
      <Select errorMessage={fieldError} variant="flat" aria-label="Country and calling code" id={prefix + "-country"} name="country"
        selectedKeys={[country]} disallowEmptySelection isRequired onChange={event => setCountry(event.target.value)}
        classNames={{ trigger: styles.countrySelect, innerWrapper: styles.countryInner, value: styles.countryValue }}
        renderValue={() => selected && <>
          <span className={styles.countryFlag} role="img" aria-label={selected.name}>{selected.flag}</span>
          <span>{selected.dial}</span>
        </>}
        popoverProps={{
          placement: "bottom-start", offset: 6, portalContainer: dialog ?? undefined,
          style: { minWidth: "min(304px, calc(100vw - 32px))" }, classNames: { content: styles.countryList }
        }}
        itemHeight={44} maxListboxHeight={264}>
        {options.map(item => <SelectItem key={item.code} textValue={item.name + " (" + item.dial + ")"}
          classNames={{ base: styles.countryOption, title: styles.countryName }}
          endContent={<span className={styles.dialCode}>{item.dial}</span>}>
          {item.name}
        </SelectItem>)}
      </Select>
      <TextField aria-labelledby={prefix + "-label"} classNames={{ inputWrapper: styles.inputWrapper, input: styles.inputControl }} variant="flat" id={prefix + "-number"} name="nationalNumber" type="tel" inputMode="tel" autoComplete="tel-national"
        validate={number => !number || jobsPhoneInput.safeParse({ country, nationalNumber: number }).success
          ? null : "Enter a valid phone number for the selected country."}
        minLength={4} maxLength={24} defaultValue={initialNumber} placeholder="Phone number" isRequired />
    </div>
  </div>;
}
