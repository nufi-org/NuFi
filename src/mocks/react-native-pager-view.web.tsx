import i18n from "@/src/i18n";
import React, { Children } from "react";
import { View, StyleSheet, TouchableOpacity, Text } from "react-native";

export default class PagerView extends React.Component<any, any> {
  constructor(props: any) {
    super(props);
    this.state = {
      currentPage: props.initialPage || 0,
    };
  }

  setPage(pageNumber: number) {
    this.setState({ currentPage: pageNumber });
    if (this.props.onPageSelected) {
      this.props.onPageSelected({ nativeEvent: { position: pageNumber } });
    }
  }

  setPageWithoutAnimation(pageNumber: number) {
    this.setPage(pageNumber);
  }

  render() {
    const { children, style, testID, ...props } = this.props;
    const { currentPage } = this.state;
    const childrenArray = Children.toArray(children);
    const totalPages = childrenArray.length;
    const hideWebFooter = testID === "onboarding-pager";

    const goToNext = () => {
      if (currentPage < totalPages - 1) {
        this.setPage(currentPage + 1);
      }
    };

    const goToPrev = () => {
      if (currentPage > 0) {
        this.setPage(currentPage - 1);
      }
    };

    return (
      <View style={[styles.container, style]} testID={testID} {...props}>
        {/* عرض الشريحة النشطة فقط */}
        <View
          style={[
            styles.pageContainer,
            hideWebFooter && { paddingBottom: 0 },
          ]}
        >
          {childrenArray[currentPage] || childrenArray[0]}
        </View>

        {/* أزرار تنقل سفلية مخصصة للويب لتسهيل التجربة بالماوس */}
        {!hideWebFooter && (
          <View style={styles.webNavFooter}>
            <TouchableOpacity
              style={[
                styles.navButton,
                currentPage === 0 && styles.disabledButton,
              ]}
              onPress={goToPrev}
              disabled={currentPage === 0}
            >
              <Text style={styles.navButtonText}>
                {i18n.t("onboarding.previous")}
              </Text>
            </TouchableOpacity>

          {/* مؤشرات الصفحات (Dots) */}
          <View style={styles.dotsContainer}>
            {childrenArray.map((_, index) => (
              <TouchableOpacity
                key={index}
                onPress={() => this.setPage(index)}
                style={[
                  styles.dot,
                  currentPage === index ? styles.activeDot : styles.inactiveDot,
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            style={[
              styles.navButton,
              currentPage === totalPages - 1 && styles.disabledButton,
            ]}
            onPress={goToNext}
            disabled={currentPage === totalPages - 1}
          >
            <Text style={styles.navButtonText}>
              {i18n.t("onboarding.next")}
            </Text>
          </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: "relative",
  },
  pageContainer: {
    flex: 1,
    paddingBottom: 60, // مساحة لشريط التنقل السفلي
  },
  webNavFooter: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  navButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: "#2563eb",
    borderRadius: 8,
  },
  disabledButton: {
    backgroundColor: "#cbd5e1",
  },
  navButtonText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 14,
  },
  dotsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 3,
  },
  activeDot: {
    backgroundColor: "#2563eb",
    width: 20,
  },
  inactiveDot: {
    backgroundColor: "#cbd5e1",
  },
});
