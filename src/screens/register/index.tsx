import ScreenView from "@/src/components/ScreenView";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import PagerView from "react-native-pager-view";
import RegisterBasic from "./components/registerBasic";
import RegisterPersonal from "./components/registerPersonal";
import RegisterReview from "./components/registerReview";
import RegisterSuccess from "./components/registerSuccess";
import { useRef } from "react";
import { RegisterFooter } from "./RegisterFooter";
import { useRegisterForm } from "./useRegisterForm";

const Register = () => {
  const pagerRef = useRef<PagerView>(null);
  const form = useRegisterForm(pagerRef);
  const handleNext = () => {
    if (form.activeStep < 2) {
      pagerRef.current?.setPage(form.activeStep + 1);
      form.setActiveStep(form.activeStep + 1);
    } else {
      form.handleRegisterButtonPress();
    }
  };
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <ScreenView scrollable={false} padding>
        <PagerView
          ref={pagerRef}
          initialPage={0}
          style={{ flex: 1 }}
          onPageSelected={(e) => form.setActiveStep(e.nativeEvent.position)}
        >
          <View key={0}>
            <RegisterBasic
              email={form.email}
              setEmail={form.setEmail}
              password={form.password}
              setPassword={form.setPassword}
              passwordVerify={form.passwordVerify}
              setPasswordVerify={form.setPasswordVerify}
              passwordErrors={form.passwordErrors}
            />
          </View>
          <View key={1}>
            <RegisterPersonal
              name={form.name}
              lastName={form.lastName}
              age={form.age}
              weight={form.weight}
              height={form.height}
              gender={form.gender}
              onChangeName={form.setName}
              onChangeLastName={form.setLastName}
              onAgeChange={form.setAge}
              onChangeWeight={form.setWeight}
              onChangeHeight={form.setHeight}
              onChangeGender={form.setGender}
            />
          </View>
          <View key={2}>
            <RegisterReview name={form.name} lastName={form.lastName} />
          </View>
          <View key={3}>
            <RegisterSuccess />
          </View>
        </PagerView>
        <RegisterFooter
          activeStep={form.activeStep}
          passwordErrors={form.passwordErrors}
          onNext={handleNext}
        />
      </ScreenView>
    </SafeAreaView>
  );
};

export default Register;
