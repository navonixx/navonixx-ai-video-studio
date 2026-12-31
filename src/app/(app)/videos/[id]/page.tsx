import { VideoPage } from "../../../../components/video-page.tsx";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <VideoPage id={(await params).id} />; }
