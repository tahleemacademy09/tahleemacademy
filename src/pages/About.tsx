import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  Heart, Target, Eye, GraduationCap, CheckCircle, BookOpen,
  Compass, Users, ShieldCheck, Sparkles, ArrowRight, Globe2,
} from "lucide-react";
import { Helmet } from "react-helmet-async";

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.45 } }),
};

const About = () => {
  const { t } = useLanguage();

  const pillars = [
    {
      icon: BookOpen,
      title: t("Sound foundations", "تأسيس متين"),
      body: t(
        "Build understanding step by step, beginning with the foundations and progressing into more advanced learning.",
        "نبني الفهم خطوة خطوة، بدءًا من الأساسيات والتدرج إلى مراحل علمية أعلى."
      ),
    },
    {
      icon: ShieldCheck,
      title: t("Authentic learning", "تعلم أصيل"),
      body: t(
        "Give due attention to the Qur'an, the Sunnah and the recognised foundations of the Islamic sciences.",
        "نولي القرآن والسنة وأصول العلوم الإسلامية المعتمدة عناية واهتمامًا."
      ),
    },
    {
      icon: Users,
      title: t("Guided by teachers", "بإشراف المعلمين"),
      body: t(
        "Learn with guidance, correction and encouragement rather than relying on self-study alone.",
        "يتعلم الطالب بالتوجيه والتصحيح والتشجيع، لا بالاعتماد على التعلم الفردي وحده."
      ),
    },
    {
      icon: Compass,
      title: t("Steady progress", "تقدم متدرج"),
      body: t(
        "Follow a clear learning path, practise consistently and strengthen what has already been learned.",
        "يسير الطالب في مسار واضح، ويداوم على التطبيق، ويرسخ ما تعلمه."
      ),
    },
  ];

  const values = [
    t("Sincerity and seeking Allah's pleasure", "الإخلاص وابتغاء مرضاة الله"),
    t("Sound knowledge and careful understanding", "العلم الصحيح والفهم المتقن"),
    t("Good character, respect and humility", "حسن الخلق والاحترام والتواضع"),
    t("Consistency, patience and discipline", "المداومة والصبر والانضباط"),
    t("Cooperation and beneficial community", "التعاون والمجتمع النافع"),
  ];

  const instructors = [
    {
      name: t("Ustadh Mustapha (Abu Yazeed)", "الأستاذ مصطفى (أبو يزيد)"),
      role: t("Foundations & Arabic", "الأساسيات واللغة العربية"),
      points: [
        t("Focuses on building a disciplined foundation in classical Arabic.", "يركز على بناء أساس منضبط في اللغة العربية."),
        t("Guides learners through essential language skills with structured lessons.", "يوجه المتعلمين في المهارات اللغوية الأساسية من خلال دروس منظمة."),
        t("Encourages clarity, accuracy and confidence from the foundational level upward.", "يعزز الوضوح والدقة والثقة ابتداءً من المستوى التأسيسي."),
      ],
    },
    {
      name: t("Ustadh Muhyidden (Abu Zineerah)", "الأستاذ محي الدين (أبو زنيرة)"),
      role: t("Arabic & Conceptual Understanding", "اللغة العربية وتوضيح المفاهيم"),
      points: [
        t("Helps learners understand Arabic concepts in a clear and accessible way.", "يساعد المتعلمين على فهم المفاهيم العربية بأسلوب واضح وميسر."),
        t("Breaks down complex linguistic and Islamic topics into manageable lessons.", "يبسط الموضوعات اللغوية والإسلامية المعقدة في دروس ميسرة."),
        t("Connects understanding with practical application.", "يربط الفهم بالتطبيق العملي."),
      ],
    },
    {
      name: t("Ustadh Yusuf (Al-Fawāiz)", "الأستاذ يوسف (الفوائز)"),
      role: t("Qur'anic Recitation & Tajwīd", "التلاوة القرآنية والتجويد"),
      points: [
        t("Teaches Qur'anic recitation with attention to pronunciation and Tajwīd.", "يعلم التلاوة القرآنية مع العناية بالنطق وأحكام التجويد."),
        t("Supports learners in improving accuracy and confidence in recitation.", "يساعد المتعلمين على تحسين الدقة والثقة في التلاوة."),
        t("Encourages a careful and consistent relationship with the Qur'an.", "يشجع على الصلة المتقنة والمستمرة بالقرآن الكريم."),
      ],
    },
  ];

  return (
    <div className="overflow-hidden">
      <Helmet>
        <title>About Tahleem Academy | Qur'an, Arabic & Islamic Studies</title>
        <meta name="description" content="Discover Tahleem Academy's approach to structured Qur'an, Arabic and Islamic studies learning, guided by teachers and built on sound foundations." />
      </Helmet>

      <section className="relative bg-accent geometric-pattern">
        <div className="container mx-auto px-4 py-16 text-center md:py-20">
          <motion.div initial="hidden" animate="visible" variants={fadeUp} custom={0}>
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              {t("Knowledge • Practice • Growth", "العلم • العمل • الارتقاء")}
            </p>
            <h1 className="mb-5 text-3xl font-bold tracking-tight md:text-5xl">
              {t("About Tahleem Academy", "عن أكاديمية التعليم")}
            </h1>
            <p className="mx-auto max-w-3xl text-base leading-8 text-muted-foreground md:text-lg">
              {t(
                "A place to learn, practise and grow in beneficial knowledge — with the Qur'an at the heart of our journey.",
                "منارة للتعلم والعمل والارتقاء بالعلم النافع، والقرآن الكريم في قلب رحلتنا التعليمية."
              )}
            </p>
            <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-muted-foreground">
              {t(
                "Tahleem Academy provides structured online learning in Qur'anic studies, Arabic and Islamic subjects. We aim to make serious learning clear, guided and accessible to learners at different stages.",
                "تقدم أكاديمية التعليم تعليمًا إلكترونيًا منظمًا في علوم القرآن واللغة العربية والعلوم الإسلامية، ونسعى إلى تيسير طلب العلم الجاد بأسلوب واضح وموجه يناسب المتعلمين في مراحل مختلفة."
              )}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild><Link to="/courses">{t("Explore Our Courses", "استكشف الدورات")} <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              <Button asChild variant="outline"><Link to="/contact">{t("Contact the Academy", "تواصل مع الأكاديمية")}</Link></Button>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-14 md:py-16">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="mb-2 text-sm font-semibold text-primary">{t("Who we are", "من نحن")}</p>
          <h2 className="mb-4 text-2xl font-bold md:text-3xl">{t("Learning with purpose and direction", "تعلم هادف ذو منهج واضح")}</h2>
          <p className="leading-8 text-muted-foreground">
            {t(
              "We believe that beneficial knowledge should shape both understanding and conduct. Our learning experience is designed to help students build strong foundations, develop practical skills and approach their studies with sincerity, patience and consistency.",
              "نؤمن بأن العلم النافع ينبغي أن يثمر فهمًا صحيحًا وسلوكًا حسنًا. وقد صممنا تجربتنا التعليمية لمساعدة الطلاب على بناء أصول راسخة، وتنمية المهارات العملية، والإقبال على العلم بالإخلاص والصبر والمداومة."
            )}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.div key={item.title} initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp} custom={i}>
                <Card className="h-full border-border/70 shadow-sm transition-shadow hover:shadow-md">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
                    <h3 className="mb-2 font-semibold">{item.title}</h3>
                    <p className="text-sm leading-7 text-muted-foreground">{item.body}</p>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </section>

      <section className="bg-muted/40 py-14 md:py-16">
        <div className="container mx-auto px-4">
          <div className="grid gap-6 md:grid-cols-3">
            <Card className="h-full border-none shadow-sm">
              <CardContent className="p-7">
                <Target className="mb-4 h-8 w-8 text-primary" />
                <h3 className="mb-3 text-xl font-semibold">{t("Our Mission", "رسالتنا")}</h3>
                <p className="text-sm leading-7 text-muted-foreground">
                  {t(
                    "To provide accessible and structured Islamic education that helps learners understand their religion, improve their recitation, develop their Arabic and apply beneficial knowledge in everyday life.",
                    "تقديم تعليم إسلامي ميسر ومنظم يعين المتعلمين على فهم دينهم، وتحسين تلاوتهم، وتنمية لغتهم العربية، والعمل بالعلم النافع في حياتهم."
                  )}
                </p>
              </CardContent>
            </Card>
            <Card className="h-full border-none shadow-sm">
              <CardContent className="p-7">
                <Eye className="mb-4 h-8 w-8 text-primary" />
                <h3 className="mb-3 text-xl font-semibold">{t("Our Vision", "رؤيتنا")}</h3>
                <p className="text-sm leading-7 text-muted-foreground">
                  {t(
                    "To nurture a community of learners who value sound knowledge, love the Qur'an, pursue understanding and reflect Islamic manners in their lives.",
                    "بناء مجتمع من المتعلمين يعظمون العلم الصحيح، ويحبون القرآن، ويسعون إلى الفهم، ويتحلون بالآداب الإسلامية في حياتهم."
                  )}
                </p>
              </CardContent>
            </Card>
            <Card className="h-full border-none shadow-sm">
              <CardContent className="p-7">
                <Heart className="mb-4 h-8 w-8 text-primary" />
                <h3 className="mb-3 text-xl font-semibold">{t("Our Values", "قيمنا")}</h3>
                <ul className="space-y-3 text-sm text-muted-foreground">
                  {values.map((value) => <li key={value} className="flex items-start gap-2"><CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{value}</span></li>)}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-14 md:py-16">
        <div className="mx-auto mb-9 max-w-3xl text-center">
          <p className="mb-2 text-sm font-semibold text-primary">{t("The learning experience", "التجربة التعليمية")}</p>
          <h2 className="mb-4 text-2xl font-bold md:text-3xl">{t("A clear path from learning to practice", "طريق واضح من التعلم إلى التطبيق")}</h2>
          <p className="leading-7 text-muted-foreground">
            {t(
              "Students are guided through a learning journey that connects lessons with practice and steady improvement.",
              "نوجه الطلاب في رحلة تعليمية تربط الدروس بالتطبيق والتحسن المستمر."
            )}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { n: "01", title: t("Choose your path", "اختر مسارك"), body: t("Explore the available programmes and find the area of study that matches your learning goals.", "تعرف على البرامج المتاحة واختر مجال الدراسة الذي يناسب أهدافك.") },
            { n: "02", title: t("Learn with guidance", "تعلم بالتوجيه"), body: t("Follow lessons, ask questions and receive guidance as you work through your subjects.", "تابع الدروس، واطرح الأسئلة، واستفد من التوجيه أثناء دراسة المواد.") },
            { n: "03", title: t("Practise and progress", "طبق وتقدم"), body: t("Strengthen your learning through revision, practice and continued effort.", "رسخ تعلمك بالمراجعة والتطبيق والاستمرار في الاجتهاد.") },
          ].map((step, i) => (
            <motion.div key={step.n} initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp} custom={i}>
              <Card className="h-full">
                <CardContent className="p-6">
                  <span className="mb-4 inline-flex rounded-lg bg-primary/10 px-3 py-1 text-sm font-bold text-primary">{step.n}</span>
                  <h3 className="mb-2 text-lg font-semibold">{step.title}</h3>
                  <p className="text-sm leading-7 text-muted-foreground">{step.body}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="bg-muted/40 py-14 md:py-16">
        <div className="container mx-auto px-4">
          <div className="mx-auto mb-9 max-w-3xl text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Globe2 className="h-5 w-5" /></div>
            <h2 className="mb-3 text-2xl font-bold md:text-3xl">{t("What you can study", "ماذا يمكنك أن تدرس؟")}</h2>
            <p className="leading-7 text-muted-foreground">
              {t(
                "Our programmes bring together essential areas of Qur'anic, Arabic and Islamic learning.",
                "تجمع برامجنا بين مجالات أساسية من علوم القرآن واللغة العربية والعلوم الإسلامية."
              )}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [t("Qur'an & Hifdh", "القرآن والحفظ"), t("Recitation, Tajwīd, memorisation and revision.", "التلاوة والتجويد والحفظ والمراجعة.")],
              [t("Arabic Language", "اللغة العربية"), t("Build skills in reading, writing, grammar and understanding.", "تنمية مهارات القراءة والكتابة والنحو والفهم.")],
              [t("Islamic Studies", "العلوم الإسلامية"), t("Study foundational subjects that strengthen religious understanding.", "دراسة العلوم الأساسية التي ترسخ الفهم الديني.")],
              [t("Texts & Supporting Subjects", "المتون والمواد المساندة"), t("Progress through selected texts and related learning subjects.", "التدرج في المتون المختارة والمواد العلمية المساندة.")],
            ].map(([title, body]) => (
              <Card key={title} className="border-border/70 bg-background">
                <CardContent className="p-5">
                  <Sparkles className="mb-3 h-5 w-5 text-primary" />
                  <h3 className="mb-2 font-semibold">{title}</h3>
                  <p className="text-sm leading-7 text-muted-foreground">{body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="mt-7 text-center">
            <Button asChild variant="outline"><Link to="/courses">{t("View all courses", "عرض جميع الدورات")} <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-14 md:py-16">
        <div className="mb-9 text-center">
          <p className="mb-2 text-sm font-semibold text-primary">{t("Our teaching team", "فريقنا التعليمي")}</p>
          <h2 className="mb-3 text-2xl font-bold md:text-3xl">{t("Learn with dedicated instructors", "تعلم مع معلمين مخلصين")}</h2>
          <p className="mx-auto max-w-2xl text-sm leading-7 text-muted-foreground">
            {t(
              "Our instructors support students through clear explanations, structured lessons and attention to the skills each subject requires.",
              "يدعم معلمونا الطلاب بالشرح الواضح والدروس المنظمة والعناية بالمهارات التي يتطلبها كل علم."
            )}
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {instructors.map((inst, i) => (
            <motion.div key={inst.name} initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp} custom={i}>
              <Card className="h-full">
                <CardContent className="p-6">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10"><GraduationCap className="h-7 w-7 text-primary" /></div>
                  <h3 className="mb-1 text-center text-lg font-semibold">{inst.name}</h3>
                  <p className="mb-5 text-center text-sm font-medium text-primary">{inst.role}</p>
                  <ul className="space-y-3 text-sm text-muted-foreground">
                    {inst.points.map((point) => <li key={point} className="flex items-start gap-2"><CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span className="leading-6">{point}</span></li>)}
                  </ul>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="container mx-auto px-4 pb-16">
        <div className="rounded-2xl bg-primary px-6 py-10 text-center text-primary-foreground md:px-12">
          <h2 className="mb-3 text-2xl font-bold md:text-3xl">{t("Take the next step in your learning", "ابدأ خطوتك التالية في طلب العلم")}</h2>
          <p className="mx-auto mb-6 max-w-2xl text-sm leading-7 opacity-90">
            {t(
              "Whether you are strengthening your foundations or seeking to advance your studies, we welcome you to explore the learning opportunities at Tahleem Academy.",
              "سواء كنت تسعى إلى ترسيخ أساسك العلمي أو التقدم في دراستك، ندعوك للتعرف على الفرص التعليمية في أكاديمية التعليم."
            )}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild variant="secondary"><Link to="/courses">{t("Explore programmes", "استكشف البرامج")}</Link></Button>
            <Button asChild variant="outline" className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10"><Link to="/contact">{t("Ask us a question", "اطرح سؤالك")}</Link></Button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default About;
