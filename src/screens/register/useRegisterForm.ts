import { useEffect, useState } from "react";
import type { MutableRefObject } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import type PagerView from "react-native-pager-view";
import useRegister from "@/src/query/hooks/useRegister";
import type { PasswordErrors } from "./types";

const isValidEmail = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  return at > 0 && dot > at + 1 && dot < value.length - 1 && !/\s/.test(value);
};

const resolveFieldStatus = (
  empty: boolean,
  valid: boolean,
): PasswordErrors[keyof PasswordErrors] => {
  if (empty) return "default";
  return valid ? "satisfied" : "error";
};

export const buildPasswordErrors = (
  email: string,
  password: string,
  passwordVerify: string,
): PasswordErrors => ({
  length: resolveFieldStatus(password.length === 0, password.length >= 8),
  uppercase: resolveFieldStatus(password.length === 0, /[A-Z]/.test(password)),
  lowercase: resolveFieldStatus(password.length === 0, /[a-z]/.test(password)),
  match: resolveFieldStatus(
    password.length === 0,
    password === passwordVerify,
  ),
  validEmail: resolveFieldStatus(email.length === 0, isValidEmail(email)),
});

export const isRegisterFormReady = (errors: PasswordErrors): boolean =>
  Object.values(errors).every((status) => status === "satisfied");

export function useRegisterForm(pagerRef: MutableRefObject<PagerView | null>) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVerify, setPasswordVerify] = useState("");
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [age, setAge] = useState("");
  const [weight, setWeight] = useState(70);
  const [height, setHeight] = useState(170);
  const [gender, setGender] = useState("male");
  const [activeStep, setActiveStep] = useState(0);
  const passwordErrors = buildPasswordErrors(email, password, passwordVerify);
  const { register, isSuccess, error } = useRegister({
    email,
    password,
    birthDate: age,
    height,
    weight,
    gender,
    firstName: name,
    lastName,
  });
  useEffect(() => {
    if (error) {
      Alert.alert(t("register.ERROR_TITLE"), t("register.ERROR_MESSAGE"));
      pagerRef.current?.setPage(0);
    }
    if (isSuccess) {
      pagerRef.current?.setPage(3);
    }
  }, [error, isSuccess, pagerRef, t]);
  const handleRegisterButtonPress = () => {
    register();
  };
  return {
    email,
    setEmail,
    password,
    setPassword,
    passwordVerify,
    setPasswordVerify,
    name,
    lastName,
    age,
    weight,
    height,
    gender,
    activeStep,
    setActiveStep,
    passwordErrors,
    setName,
    setLastName,
    setAge,
    setWeight,
    setHeight,
    setGender,
    handleRegisterButtonPress,
  };
}
