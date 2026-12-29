import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "市场观察 | 恒生指数",
  description: "恒生指数日度历史数据与市场走势",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
