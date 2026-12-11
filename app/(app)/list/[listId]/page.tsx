import { redirect } from "next/navigation";

import { ListDetail } from "@/app/components/list-detail";
import { AuthError } from "@/be/auth/auth-error";
import { getList } from "@/be/list/get-list";

export default async function ListPage({
  params,
}: {
  params: Promise<{ listId: string }>;
}): Promise<React.JSX.Element> {
  const { listId } = await params;

  // Anonymous users and missing lists land on the home page (same behavior
  // as when this went through a server action).
  let result: Awaited<ReturnType<typeof getList>>;
  try {
    result = await getList({ listId });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect("/");
    }
    throw error;
  }

  if (!result.success) {
    redirect("/");
  }

  return <ListDetail initialList={result.data} />;
}
