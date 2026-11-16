import { Redirect } from "expo-router";
import Storage from "../storage";
import { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";

const HomeScreen = () => {
  const [isReady, setIsReady] = useState(false);
  const [redirectTo, setRedirectTo] = useState<string>("/onboarding");

  useEffect(() => {
    try {
      // قراءة حالة الـ Onboarding وحالة الضيف من التخزين المحلي
      const onboardingCompleted = Storage.getItem("ONBOARDING_COMPLETED");
      const isGuest = Storage.getItem("IS_GUEST");
      
      // التحقق الصارم من إتمام جولة الترحيب
      if (onboardingCompleted === "true") {
        // إذا كان المستخدم ضيفاً مسجلاً محلياً، توجه به مباشرة للواجهة الرئيسية
        if (isGuest === "true") {
          setRedirectTo("/(auth)/(tabs)/(home)");
        } else {
          // وإلا فتوجه به لصفحة تسجيل الدخول العادية
          setRedirectTo("/login");
        }
      } else {
        setRedirectTo("/onboarding");
      }
    } catch (e) {
      console.warn("Error reading storage:", e);
      setRedirectTo("/onboarding");
    } finally {
      setIsReady(true);
    }
  }, []);

  // عرض مؤشر تحميل آمن ريثما يتم التحقق من التخزين المحلي لتجنب أخطاء العرض
  if (!isReady) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#ffffff" }}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return <Redirect href={redirectTo as any} />;
};

export default HomeScreen;