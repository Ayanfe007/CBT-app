import ResultsBreakdownPage from '@/components/admin/pages/ResultsBreakdownPage';

export default function SecretAdminResultsBreakdownPage({
  params,
}: {
  params: Promise<{ adminSlug: string; id: string }>;
}) {
  return <ResultsBreakdownPage params={params} />;
}
