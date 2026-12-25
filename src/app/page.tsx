import { BuiltShowcase } from "@/components/landing/BuiltShowcase";
import { CtaBand } from "@/components/landing/CtaBand";
import { DataPromise } from "@/components/landing/DataPromise";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingFaq } from "@/components/landing/LandingFaq";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHeader, TopRibbon } from "@/components/landing/LandingHeader";
import { SetupConfigurator } from "@/components/landing/SetupConfigurator";
import { SurfacesSection } from "@/components/landing/SurfacesSection";
import { WhyBento } from "@/components/landing/WhyBento";

export default function LandingPage() {
  return (
    <div className="landing min-h-screen overflow-x-clip bg-bg font-sans">
      <div className="sticky top-0 z-40">
        <TopRibbon />
        <LandingHeader />
      </div>
      <main>
        <HeroSection />
        <WhyBento />
        <SetupConfigurator />
        <HowItWorks />
        <SurfacesSection />
        <DataPromise />
        <BuiltShowcase />
        <CtaBand />
        <LandingFaq />
      </main>
      <LandingFooter />
    </div>
  );
}
