import { notFound } from "next/navigation";
import { ModulePage } from "@/components/module-page";
import { getModuleBySlug } from "@/lib/product-modules";

export default async function ProductModuleRoute({
  params
}: {
  params: Promise<{ module: string }>;
}) {
  const { module: slug } = await params;
  const module = getModuleBySlug(slug);

  if (!module) {
    notFound();
  }

  return <ModulePage module={module} />;
}