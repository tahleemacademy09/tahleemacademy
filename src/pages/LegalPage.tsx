import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, ShieldCheck, Scale } from "lucide-react";

type LegalPageProps = { type: "privacy" | "terms" };

const privacySections = [
  {
    title: "1. Information we collect",
    body: [
      "Account and contact details such as your name, email address, telephone number and information you provide during registration.",
      "Learning and academy records, which may include your class and level, course registrations, attendance, assessments, grades, certificates, progress, teacher feedback and communications with the Academy.",
      "Learning-session information. When you join a live class, recitation, assessment or other interactive activity, the service may process your audio, video, chat messages and related technical information. A session may be recorded where the feature is enabled; participants should be shown an appropriate notice before recording.",
      "Technical and usage information such as device and browser details, approximate network information, log events and pages or features used. This helps us operate, protect and improve the platform.",
      "Payment and transaction information needed to administer fees. Payments may be handled by a payment provider; we do not intend to collect or store full payment-card details on the Academy platform."
    ]
  },
  {
    title: "2. How we use information",
    body: [
      "To create and secure accounts, verify email addresses, and provide sign-in options including Google sign-in where enabled.",
      "To deliver classes, learning materials, assessments, student support, progress tracking, certificates and academy administration.",
      "To send essential account, registration, class, assessment, payment and service messages.",
      "To protect students and the platform, investigate misuse, troubleshoot technical issues and meet applicable legal obligations.",
      "To understand how the platform is used and improve its reliability, accessibility and educational services."
    ]
  },
  {
    title: "3. Service providers and sharing",
    body: [
      "We may use trusted service providers to host the platform and data, authenticate accounts, deliver email, support live classes and recordings, process payments, and maintain security. These providers process information only as needed to provide their services to the Academy and under their applicable terms and safeguards.",
      "Depending on the feature in use, providers may include Supabase for authentication and backend services, Google for Google sign-in, Resend for email delivery, and live-class, hosting or infrastructure providers such as LiveKit, Cloudflare and Vercel.",
      "We do not sell personal information. We do not disclose student information publicly. We may share information with authorised Academy staff who need it for teaching or administration, with a service provider as described above, or where disclosure is required to protect people, enforce our terms or comply with law."
    ]
  },
  {
    title: "4. Student recordings and learning content",
    body: [
      "Audio, video, chat and submitted learning work may be available to the relevant teachers and authorised Academy administrators for teaching, assessment, safeguarding, review and service operation.",
      "Where classes or assessments are recorded, the Academy should provide notice in the relevant feature. Please do not record, copy, publish or redistribute another participant's voice, image, messages or learning work without appropriate permission.",
      "Students should avoid sharing sensitive personal information in class chats or recordings."
    ]
  },
  {
    title: "5. Children and guardian responsibilities",
    body: [
      "If a student is under 18, a parent or legal guardian should be involved in registration and provide any consent required by applicable law. Parents or guardians may contact the Academy to ask about a child's account or information, subject to reasonable identity and authority checks.",
      "We ask students and guardians to provide accurate information and to tell us when account or contact details change."
    ]
  },
  {
    title: "6. Security and retention",
    body: [
      "We use administrative, technical and organisational measures intended to protect information. No online service or method of transmission can be guaranteed completely secure.",
      "We keep information for as long as reasonably necessary to provide the service, maintain academic and administrative records, resolve disputes, protect the Academy and meet legal or accounting requirements. Retention periods may differ by record type.",
      "Please use a strong, unique password and keep sign-in credentials private. Tell us promptly if you believe your account has been accessed without permission."
    ]
  },
  {
    title: "7. Your choices and requests",
    body: [
      "You may ask to access, correct or delete personal information, or raise an objection or concern about its use, by contacting the Academy. We may need to verify your identity and may retain certain records where there is a lawful or legitimate reason to do so.",
      "You can manage some browser permissions, including camera and microphone access, through your device settings. Disabling them may prevent participation in features that require them.",
      "You can stop using the platform and request account assistance. Deleting an account may not immediately remove records that the Academy is required or permitted to retain."
    ]
  },
  {
    title: "8. Cookies and similar technologies",
    body: [
      "The website and app may use essential browser storage or similar technologies to keep you signed in, remember preferences, maintain security and support platform functionality. Your browser settings may allow you to clear or restrict some storage, but doing so can affect the service."
    ]
  },
  {
    title: "9. Changes to this policy",
    body: [
      "We may update this Privacy Policy when our services, providers or legal requirements change. The current version will be published on this page with an updated effective date. Material changes may also be communicated through the platform or by email."
    ]
  },
  {
    title: "10. Contact",
    body: [
      "For privacy questions or requests, contact Tahleem Academy at Tahleemacademy09@gmail.com or through the Contact page on our website."
    ]
  }
];

const termsSections = [
  {
    title: "1. Acceptance and eligibility",
    body: [
      "By accessing or using Tahleem Academy, you agree to these Terms of Service and any additional rules shown for a course, class, assessment or programme. If you do not agree, do not use the service.",
      "You must provide accurate registration information and be legally able to accept these terms. A parent or legal guardian must review and accept these terms on behalf of a student under 18 where required by law."
    ]
  },
  {
    title: "2. Accounts and security",
    body: [
      "Keep your login details confidential and do not share, transfer or allow another person to use your account. You are responsible for activity carried out through your account, except where caused by a failure for which the Academy is responsible.",
      "Notify the Academy promptly if you suspect unauthorised access or discover incorrect account information. We may verify identity before changing account details or disclosing student records."
    ]
  },
  {
    title: "3. Educational services",
    body: [
      "Tahleem Academy provides Islamic and Arabic education, Qur'an learning and recitation, classes, learning materials, assessments, progress tools and related services. The availability, schedule, teachers, course structure and features may change as the Academy develops its programmes.",
      "Learning outcomes vary by student and depend on attendance, effort, practice and other factors. The Academy does not guarantee a particular grade, level, certificate or result unless a specific written programme description expressly says otherwise.",
      "Teachers and authorised administrators may review student submissions, recitations, attendance, assessments and progress for educational and administrative purposes."
    ]
  },
  {
    title: "4. Student conduct and safeguarding",
    body: [
      "Treat teachers, staff and fellow students respectfully. Do not harass, threaten, bully, discriminate against, impersonate or intimidate anyone.",
      "Do not disrupt classes, misuse chat or live-session features, share inappropriate or unlawful material, attempt to access another person's account or records, interfere with platform security, or use the service for an unrelated unlawful purpose.",
      "Follow class instructions, assessment rules and safeguarding directions. The Academy may investigate reported concerns and take proportionate action to protect students and the learning environment."
    ]
  },
  {
    title: "5. Classes, recordings and communications",
    body: [
      "Live classes may use microphone, camera, chat, screen-sharing and recording features. Use these features only for their intended educational purpose and follow any recording notice or teacher instruction.",
      "Do not capture, publish, distribute or commercially use another participant's image, voice, messages or personal information without permission. Do not share class links or access codes with unauthorised people.",
      "The Academy may send service-related communications about accounts, registration, lessons, assessments, payments, safety and changes to the platform."
    ]
  },
  {
    title: "6. Fees, payments and refunds",
    body: [
      "Any applicable tuition, registration, examination or programme fees will be displayed or communicated before the relevant payment is requested. You are responsible for checking the amount, currency, due date and payment instructions.",
      "Payments may be processed by an external payment provider and may be subject to that provider's terms. Do not send card PINs, passwords or one-time passcodes to Academy staff.",
      "Refunds, cancellations, missed classes and changes to paid programmes are handled according to the specific fee or programme policy communicated by the Academy and applicable law. Contact the Academy if you need clarification before paying."
    ]
  },
  {
    title: "7. Learning materials and intellectual property",
    body: [
      "Unless stated otherwise, the Academy's platform design, branding, course materials, lesson content, recordings, assessments and other materials are owned by or licensed to Tahleem Academy or their respective rights holders.",
      "You may use materials for your own permitted learning. You must not reproduce, sell, publish, distribute, modify or publicly share Academy materials or recordings without prior written permission, except where applicable law permits."
    ]
  },
  {
    title: "8. Acceptable use and platform availability",
    body: [
      "Do not reverse engineer, scrape, overload, damage or attempt to bypass the platform, access controls or security measures. Do not upload malware or use the service to infringe another person's rights.",
      "We work to keep the platform available and reliable, but uninterrupted access cannot be guaranteed. Maintenance, connectivity problems, third-party outages, security events or circumstances beyond our reasonable control may affect availability."
    ]
  },
  {
    title: "9. Suspension and termination",
    body: [
      "The Academy may restrict, suspend or close an account where reasonably necessary for security, safeguarding, serious or repeated misconduct, non-payment of applicable fees, legal compliance or material breach of these terms. Where appropriate, we will provide notice and an opportunity to address the issue.",
      "You may stop using the service and contact the Academy about closing your account. Account closure does not automatically cancel outstanding payment obligations or require deletion of records that must or may lawfully be retained."
    ]
  },
  {
    title: "10. Disclaimers and liability",
    body: [
      "The platform and its services are provided on an available basis. To the extent permitted by law, the Academy excludes warranties that cannot reasonably be guaranteed, including uninterrupted or error-free operation.",
      "Nothing in these terms excludes or limits liability where doing so would be unlawful, including liability that cannot legally be excluded. Subject to that, the Academy is not responsible for indirect or consequential loss arising from use of the platform, third-party services or circumstances outside its reasonable control."
    ]
  },
  {
    title: "11. Privacy",
    body: [
      "Our collection and use of personal information is explained in the Tahleem Academy Privacy Policy, available at /privacy-policy. By using the service, you acknowledge that information is handled as described in that policy."
    ]
  },
  {
    title: "12. Changes and governing law",
    body: [
      "We may update these terms to reflect changes to our services or legal requirements. The current version will be published on this page with an updated effective date. Continued use after an update takes effect means you accept the revised terms, to the extent permitted by law.",
      "These terms are governed by the laws of the Federal Republic of Nigeria. Any dispute will be handled by the courts with appropriate jurisdiction in Nigeria, subject to any mandatory consumer protections that apply."
    ]
  },
  {
    title: "13. Contact",
    body: [
      "For questions about these terms, contact Tahleem Academy at Tahleemacademy09@gmail.com or through the Contact page on our website."
    ]
  }
];

export default function LegalPage({ type }: LegalPageProps) {
  const isPrivacy = type === "privacy";
  const sections = isPrivacy ? privacySections : termsSections;
  const title = isPrivacy ? "Privacy Policy" : "Terms of Service";

  useEffect(() => {
    document.title = `${title} | Tahleem Academy`;
    return () => { document.title = "Tahleem Academy"; };
  }, [title]);

  return (
    <div style={{ minHeight: "65vh", background: "#f8f7f1", color: "#183327", fontFamily: "'Cairo', sans-serif" }}>
      <header style={{ background: "linear-gradient(135deg,#0b261a,#174632)", color: "#fff", padding: "42px 20px 38px", position: "relative", overflow: "hidden" }}>
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, opacity: .08, backgroundImage: "radial-gradient(circle at 1px 1px,#e8c875 1px,transparent 0)", backgroundSize: "24px 24px" }} />
        <div style={{ position: "relative", maxWidth: 900, margin: "0 auto" }}>
          <Link to="/" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#ead18a", textDecoration: "none", fontSize: 13, marginBottom: 25 }}>
            <ArrowLeft size={16} /> Back to Tahleem Academy
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, display: "grid", placeItems: "center", background: "rgba(232,200,117,.14)", border: "1px solid rgba(232,200,117,.35)" }}>
              {isPrivacy ? <ShieldCheck size={22} color="#ead18a" /> : <Scale size={22} color="#ead18a" />}
            </div>
            <div>
              <div style={{ color: "#ead18a", fontSize: 11, letterSpacing: 2, textTransform: "uppercase" }}>أكاديمية التعليم · Tahleem Academy</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,.68)" }}>Official academy information</div>
            </div>
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(30px,5vw,44px)", lineHeight: 1.2, fontWeight: 800, color: "#fff" }}>{title}</h1>
          <p style={{ maxWidth: 680, margin: "12px 0 0", color: "rgba(255,255,255,.78)", lineHeight: 1.8, fontSize: 14 }}>
            {isPrivacy
              ? "How Tahleem Academy collects, uses and protects information when you use our website, learning platform and services."
              : "The conditions for using Tahleem Academy's website, learning platform, classes and educational services."}
          </p>
        </div>
      </header>

      <main style={{ maxWidth: 900, margin: "0 auto", padding: "28px 18px 54px" }}>
        <div style={{ background: "#fff", border: "1px solid #e8e5da", borderRadius: 16, padding: "18px 20px", marginBottom: 20, boxShadow: "0 8px 30px rgba(18,48,33,.04)" }}>
          <div style={{ color: "#8a7134", fontSize: 11, fontWeight: 800, letterSpacing: 1.1, textTransform: "uppercase" }}>Effective date</div>
          <div style={{ marginTop: 5, fontSize: 14, fontWeight: 700 }}>29 December 2026</div>
          <p style={{ margin: "8px 0 0", color: "#66746b", fontSize: 12, lineHeight: 1.7 }}>
            Please read this page carefully. It applies to the Tahleem Academy website and services unless a separate written policy applies to a particular programme.
          </p>
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          {sections.map((section) => (
            <section key={section.title} style={{ background: "#fff", border: "1px solid #e8e5da", borderRadius: 14, padding: "19px 20px" }}>
              <h2 style={{ margin: "0 0 10px", color: "#174632", fontSize: 17, fontWeight: 800 }}>{section.title}</h2>
              {section.body.map((paragraph, index) => (
                <p key={index} style={{ margin: index === section.body.length - 1 ? 0 : "0 0 10px", color: "#4d5e53", fontSize: 13, lineHeight: 1.85 }}>{paragraph}</p>
              ))}
            </section>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "space-between", alignItems: "center", padding: "22px 2px 0", fontSize: 13 }}>
          <Link to={isPrivacy ? "/terms" : "/privacy-policy"} style={{ color: "#176344", fontWeight: 700, textDecoration: "none" }}>
            {isPrivacy ? "Read our Terms of Service →" : "Read our Privacy Policy →"}
          </Link>
          <a href="mailto:Tahleemacademy09@gmail.com" style={{ color: "#176344", fontWeight: 700, textDecoration: "none" }}>Contact the Academy</a>
        </div>
      </main>
    </div>
  );
}
