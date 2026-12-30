import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { Mail, Phone, MapPin, Send, Loader2, MessageCircle, Clock3, BookOpen, ArrowUpRight } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const contactSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Enter a valid email"),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  message: z.string().trim().min(1, "Message is required").max(2000),
});

const numbers = [
  { display: "+234 816 331 0471", link: "2348163310471" },
  { display: "+234 816 818 4730", link: "2348168184730" },
];
const waText = encodeURIComponent("As-salamu alaykum wa rahmatullahi wa barakatuh. I would like to make an enquiry about Tahleem Academy.");

const Contact = () => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = contactSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => { if (err.path[0]) fieldErrors[err.path[0] as string] = err.message; });
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const { error } = await (supabase as any).from("contact_messages").insert({
        name: result.data.name, email: result.data.email, subject: result.data.subject,
        message: result.data.message, created_at: new Date().toISOString(),
      });
      if (error) throw error;
      toast({ title: t("Message received, jazakum Allahu khayran", "وصلتنا رسالتك، جزاك الله خيرًا"),
        description: t("Our team will review your enquiry and get back to you.", "سيراجع فريقنا رسالتك ويتواصل معك بإذن الله.") });
      setForm({ name: "", email: "", subject: "", message: "" });
    } catch {
      toast({ title: t("We couldn't send your message", "تعذر إرسال رسالتك"),
        description: t("Please try again or contact us directly by WhatsApp or email.", "يرجى المحاولة مجددًا أو التواصل معنا عبر واتساب أو البريد الإلكتروني."),
        variant: "destructive" });
    } finally { setSubmitting(false); }
  };

  return (
    <div className="min-h-full">
      <Helmet>
        <title>Contact Tahleem Academy | We're Here to Help</title>
        <meta name="description" content="Contact Tahleem Academy for enquiries about Qur'an, Arabic and Islamic studies, registration, payments and learning support." />
      </Helmet>
      <section className="bg-accent geometric-pattern">
        <div className="container mx-auto px-4 py-14 text-center md:py-16">
          <p className="mb-3 text-sm font-semibold tracking-widest text-primary">{t("WE ARE HERE TO HELP", "نسعد بخدمتكم")}</p>
          <h1 className="mb-4 text-3xl font-bold md:text-5xl">{t("Get in touch with us", "تواصل مع أكاديمية التعليم")}</h1>
          <p className="mx-auto max-w-2xl text-base leading-8 text-muted-foreground">
            {t("Assalamu alaikum wa rahmatullahi wa barakatuh. Whether you are considering enrolment, need help with your account or have a question about our programmes, our team will be glad to assist.", "السلام عليكم ورحمة الله وبركاته. سواء كنت تفكر في التسجيل، أو تحتاج إلى مساعدة في حسابك، أو لديك سؤال عن برامجنا، فسيسعد فريقنا بخدمتك.")}
          </p>
        </div>
      </section>

      <section className="container mx-auto px-4 py-12 md:py-16">
        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-5">
            <div>
              <h2 className="mb-2 text-2xl font-bold">{t("Let's talk", "يسعدنا تواصلك")}</h2>
              <p className="text-sm leading-7 text-muted-foreground">{t("Choose the contact method that is easiest for you. For a quick response, WhatsApp is a convenient option.", "اختر وسيلة التواصل الأنسب لك. وللحصول على رد سريع، يمكنك التواصل معنا عبر واتساب.")}</p>
            </div>
            <Card className="border-primary/15 shadow-sm">
              <CardContent className="space-y-4 p-5">
                <div className="flex items-center gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Phone className="h-5 w-5" /></div><div><p className="font-semibold">{t("Call or WhatsApp", "اتصال أو واتساب")}</p><p className="text-xs text-muted-foreground">{t("Our contact numbers", "أرقام التواصل")}</p></div></div>
                {numbers.map((n) => <div key={n.link} className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-3"><a className="font-semibold tracking-wide hover:text-primary" href={`tel:+${n.link}`}>{n.display}</a><a className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground" href={`https://wa.me/${n.link}?text=${waText}`} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a></div>)}
              </CardContent>
            </Card>
            <Card className="shadow-sm"><CardContent className="flex items-center gap-3 p-5"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Mail className="h-5 w-5" /></div><div className="min-w-0"><p className="text-sm text-muted-foreground">{t("Email us", "راسلنا")}</p><a className="break-all font-semibold hover:text-primary" href="mailto:Tahleemacademy09@gmail.com">Tahleemacademy09@gmail.com</a></div></CardContent></Card>
            <Card className="shadow-sm"><CardContent className="flex items-center gap-3 p-5"><div className="rounded-xl bg-primary/10 p-3 text-primary"><MapPin className="h-5 w-5" /></div><div><p className="font-semibold">{t("Learn from anywhere", "تعلم من أي مكان")}</p><p className="text-sm text-muted-foreground">{t("Online — serving learners worldwide", "تعليم إلكتروني للمتعلمين حول العالم")}</p></div></CardContent></Card>
            <div className="rounded-xl border border-primary/15 bg-primary/5 p-4"><div className="flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4 text-primary" />{t("Response and support", "الرد والدعم")}</div><p className="mt-2 text-sm leading-6 text-muted-foreground">{t("Send us your question at any time. We will respond as soon as a member of our team is available.", "أرسل سؤالك في أي وقت، وسنرد عليك بمجرد توفر أحد أعضاء فريقنا.")}</p></div>
          </div>

          <Card className="h-fit shadow-md">
            <CardHeader className="pb-3"><CardTitle className="text-2xl">{t("Send us a message", "أرسل إلينا رسالة")}</CardTitle><p className="text-sm leading-6 text-muted-foreground">{t("Please include enough detail so we can direct your enquiry to the right team.", "يرجى توضيح سؤالك بما يكفي حتى نوجهه إلى الفريق المختص.")}</p></CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className="mb-1.5 block text-sm font-medium">{t("Your name", "اسمك")}</label><Input value={form.name} onChange={e => setForm({...form,name:e.target.value})} disabled={submitting} placeholder={t("Full name","الاسم الكامل")} />{errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}</div>
                  <div><label className="mb-1.5 block text-sm font-medium">{t("Email address", "البريد الإلكتروني")}</label><Input type="email" value={form.email} onChange={e => setForm({...form,email:e.target.value})} disabled={submitting} placeholder="name@example.com" />{errors.email && <p className="mt-1 text-xs text-destructive">{errors.email}</p>}</div>
                </div>
                <div><label className="mb-1.5 block text-sm font-medium">{t("What is your enquiry about?", "ما موضوع استفسارك؟")}</label><Input value={form.subject} onChange={e => setForm({...form,subject:e.target.value})} disabled={submitting} placeholder={t("Registration, courses, payment, technical help…","التسجيل، الدورات، الدفع، الدعم الفني…")} />{errors.subject && <p className="mt-1 text-xs text-destructive">{errors.subject}</p>}</div>
                <div><label className="mb-1.5 block text-sm font-medium">{t("Your message", "رسالتك")}</label><Textarea value={form.message} onChange={e => setForm({...form,message:e.target.value})} rows={7} disabled={submitting} placeholder={t("Tell us how we can help…","أخبرنا كيف يمكننا مساعدتك…")} />{errors.message && <p className="mt-1 text-xs text-destructive">{errors.message}</p>}</div>
                <Button type="submit" className="w-full sm:w-auto" disabled={submitting}>{submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t("Sending…","جارٍ الإرسال…")}</> : <><Send className="mr-2 h-4 w-4" />{t("Send enquiry","إرسال الاستفسار")}</>}</Button>
                <p className="text-xs text-muted-foreground">{t("By sending this message, you agree that our team may contact you about your enquiry.", "بإرسال هذه الرسالة، فإنك توافق على تواصل فريقنا معك بخصوص استفسارك.")}</p>
              </form>
            </CardContent>
          </Card>
        </div>
        <div className="mx-auto mt-10 flex max-w-6xl items-center gap-3 rounded-2xl border bg-card p-5"><BookOpen className="h-6 w-6 shrink-0 text-primary" /><p className="flex-1 text-sm leading-6 text-muted-foreground">{t("Want to learn more before contacting us? Explore our programmes and find a learning path that suits your goals.", "هل ترغب في معرفة المزيد قبل التواصل معنا؟ استكشف برامجنا واختر المسار التعليمي المناسب لأهدافك.")}</p><a href="/courses" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">{t("Courses","الدورات")} <ArrowUpRight className="h-4 w-4" /></a></div>
      </section>
    </div>
  );
};

export default Contact;
