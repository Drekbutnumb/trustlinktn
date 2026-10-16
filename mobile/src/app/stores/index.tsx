import { DirectoryScreen } from "@/features/directory";

/**
 * `/stores` (the website's URL): the directory of verified stores, `?q=&platform=&community=&sort=`
 * for a filtered list. One store is `/stores/[slug]`.
 */
export default function StoresRoute() {
  return <DirectoryScreen />;
}
