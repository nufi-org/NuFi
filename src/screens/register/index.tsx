import Button from "@/src/components/Button";
import ScreenView from "@/src/components/ScreenView";
import Stepper from "@/src/components/Stepper";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import PagerView from "react-native-pager-view";
import RegisterBasic from "./components/registerBasic";
import RegisterPersonal from "./components/registerPersonal";
import type { PasswordErrors } from "./types";
import RegisterReview from "./components/registerReview";
import RegisterSuccess from "./components/registerSuccess";
import useRegister from "@/src/query/hooks/useRegister";
import { translateText } from "@/src/i18n";

const isValidEmail = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  return at > 0 && dot > at + 1 && dot < value.length - 1 && !/\s/.test(value);
};

const Register = () => {
  const pagerRef = useRef<PagerView>(null);

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [passwordVerify, setPasswordVerify] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [age, setAge] = useState<string>("");
  const [weight, setWeight] = useState<number>(70);
  const [height, setHeight] = useState<number>(170);
  const [gender, setGender] = useState<string>("male");

  const [activeStep, setActiveStep] = useState<number>(0);
  const passwordErrors: PasswordErrors = {
    length:
      password.length === 0
        ? "default"
        : password.length >= 8
          ? "satisfied"
          : "error",
    uppercase:
      password.length === 0
        ? "default"
        : /[A-Z]/.test(password)
          ? "satisfied"
          : "error",
    lowercase:
      password.length === 0
        ? "default"
        : /[a-z]/.test(password)
          ? "satisfied"
          : "error",
    match:
      password.length === 0
        ? "default"
        : password === passwordVerify
          ? "satisfied"
          : "error",
    validEmail:
      email.length === 0
        ? "default"
        : isValidEmail(email)
          ? "satisfied"
          : "error",
  };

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
    // error && Alert.alert("Error", error.message);
    if (error) {
      Alert.alert("Error", error.message);
      pagerRef.current?.setPage(0);
    }

    if (isSuccess) {
      pagerRef.current?.setPage(3);
    }
  }, [error, isSuccess]);

  const handleRegisterButtonPress = () => {
    //Gather register data and send it to the server
    register();
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <ScreenView scrollable={false} padding>
      <PagerView
        ref={pagerRef}
        initialPage={0}
        style={{ flex: 1 }}
        onPageSelected={(e) => setActiveStep(e.nativeEvent.position)}
      >
        <View key={0}>
          <RegisterBasic
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            passwordVerify={passwordVerify}
            setPasswordVerify={setPasswordVerify}
            passwordErrors={passwordErrors}
          />
        </View>
        <View key={1}>
          <RegisterPersonal
            name={name}
            lastName={lastName}
            age={age}
            weight={weight}
            height={height}
            gender={gender}
            onChangeName={setName}
            onChangeLastName={setLastName}
            onAgeChange={setAge}
            onChangeWeight={setWeight}
            onChangeHeight={setHeight}
            onChangeGender={setGender}
          />
        </View>
        <View key={2}>
          <RegisterReview name={name} lastName={lastName} />
        </View>
        <View key={3}>
          <RegisterSuccess />
        </View>
      </PagerView>
      {activeStep < 3 && (
        <View className="items-center justify-end pb-8">
          <Stepper
            steps={[
              translateText("Account"),
              translateText("Personal"),
              translateText("Review"),
            ]}
            activeStep={activeStep}
          />
          <Button
            label={
              activeStep === 2 ? translateText("Register") : translateText("Next")
            }
            disabled={
              passwordErrors.length !== "satisfied" ||
              passwordErrors.uppercase !== "satisfied" ||
              passwordErrors.lowercase !== "satisfied" ||
              passwordErrors.match !== "satisfied" ||
              passwordErrors.validEmail !== "satisfied"
            }
            onPress={() => {
              if (activeStep < 2) {
                pagerRef.current?.setPage(activeStep + 1);
                setActiveStep(activeStep + 1);
              } else {
                handleRegisterButtonPress();
              }
            }}
          />
        </View>
      )}
      </ScreenView>
    </SafeAreaView>
  );
};

export default Register;
