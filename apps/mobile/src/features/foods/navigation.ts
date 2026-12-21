import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Back to where the food flow started, or to the diary when there is no history. */
export function backFrom(router: Router) {
  if (router.canGoBack()) router.back();
  else router.replace('/nutrition');
}

/** After logging: close the food screens and show the updated diary. */
export function showDiary(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate('/nutrition');
}
