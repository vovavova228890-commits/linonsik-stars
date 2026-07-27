export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
      <h1 className="text-4xl font-bold font-mono text-primary mb-2">404</h1>
      <h2 className="text-xl font-semibold mb-4">Сторінку не знайдено</h2>
      <p className="text-muted-foreground max-w-md">
        Вибачте, але сторінка, яку ви шукаєте, не існує або була переміщена.
      </p>
    </div>
  );
}
