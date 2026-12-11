import React from "react";
import { Text, View, StyleSheet } from "react-native";

type StepperProps = {
  steps: string[];
  activeStep: number;
};

const Dot = ({
  stepName,
  active,
  completed,
}: {
  stepName: string;
  active?: boolean;
  completed?: boolean;
}) => {
  return (
    <View
      style={[
        styles.dot,
        active
          ? styles.activeDot
          : completed
            ? styles.completedDot
            : styles.inactiveDot,
      ]}
    >
      <Text
        style={[
          styles.text,
          active || completed ? styles.activeText : styles.inactiveText,
        ]}
      >
        {stepName}
      </Text>
    </View>
  );
};

const Line = ({ completed }: { completed?: boolean }) => {
  return (
    <View style={[styles.line, completed ? styles.completedLine : undefined]} />
  );
};

const Stepper = ({ steps, activeStep }: StepperProps) => {
  return (
    <View style={styles.container}>
      {steps.map((step, index) => (
        <View style={styles.stepContainer} key={index}>
          <Dot
            stepName={step}
            active={index === activeStep}
            completed={index < activeStep}
          />
          {index !== steps.length - 1 && (
            <Line completed={index < activeStep} />
          )}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 38,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  stepContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  dot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  activeDot: {
    backgroundColor: "#10b981",
    transform: [{ scale: 1.08 }],
    zIndex: 10,
  },
  completedDot: {
    backgroundColor: "#34d399",
  },
  inactiveDot: {
    backgroundColor: "#e5e7eb",
    transform: [{ scale: 1 }],
  },
  line: {
    height: 3,
    width: 18,
    backgroundColor: "#e5e7eb",
  },
  completedLine: {
    backgroundColor: "#34d399",
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  activeText: {
    color: "white",
  },
  inactiveText: {
    color: "#374151",
  },
});

export default Stepper;
