import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

/** Paylaşım bağlantısı (https://orduhaber-99edd.web.app/h/<id>) uygulamada açılınca haber ekranına yönlendirir */
export default function ShareLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={id ? { pathname: '/haber/[id]', params: { id } } : '/'} />;
}
