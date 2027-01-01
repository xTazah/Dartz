/** Apart from the other pages: a phone that is only the camera needs no account. */
export default function CameraLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <main>{children}</main>;
}
