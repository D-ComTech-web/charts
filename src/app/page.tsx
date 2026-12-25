import { AccessSplit } from "@/components/landing/AccessSplit";
import { AiBento } from "@/components/landing/AiBento";
import { DataPromise } from "@/components/landing/DataPromise";
import { EngineSplit } from "@/components/landing/EngineSplit";
import { HeroSection } from "@/components/landing/HeroSection";
import { LandingFaq } from "@/components/landing/LandingFaq";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { AnnouncementBar, LandingHeader } from "@/components/landing/LandingHeader";
import { SetupConfigurator } from "@/components/landing/SetupConfigurator";
import { SurfacesSection } from "@/components/landing/SurfacesSection";
import { WhyBento } from "@/components/landing/WhyBento";
import { WorkflowCards } from "@/components/landing/WorkflowCards";

export default function LandingPage() {
  return (
    <div className="landing min-h-screen overflow-x-hidden bg-bg font-sans">
      <AnnouncementBar />
      <LandingHeader />
      <main>
        <HeroSection />
        <WhyBento />
        <SetupConfigurator />
        <WorkflowCards />
        <SurfacesSection />
        <EngineSplit />
        <DataPromise />
        <AiBento />
        <AccessSplit />
        <LandingFaq />
      </main>
      <LandingFooter />
    </div>
  );
}
