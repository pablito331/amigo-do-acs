import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { View, type StyleProp, type ViewProps, type ViewStyle } from "react-native";

import { colors } from "@/constants/theme";

export interface ScreenContainerProps extends ViewProps {
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
}

export function ScreenContainer({ children, edges = ["top", "left", "right"], style, ...props }: ScreenContainerProps) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.background }, style]} {...props}>
      <SafeAreaView edges={edges} style={{ flex: 1 }}>
        {children}
      </SafeAreaView>
    </View>
  );
}
