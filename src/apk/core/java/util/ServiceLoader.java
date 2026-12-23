package java.util;

import java.io.*; import java.util.function.Supplier; import java.util.stream.Stream;

/** Finds implementations listed in META-INF/services of the application. */
public final class ServiceLoader<S> implements Iterable<S> {
  public interface Provider<S> extends Supplier<S> { Class<? extends S> type(); S get(); }
  private final Class<S> k; private final ClassLoader l; private List<Class<? extends S>> n; private final Map<Class<?>, S> m = new HashMap<>();
  private ServiceLoader(Class<S> k, ClassLoader l) { this.k = Objects.requireNonNull(k, "Service interface cannot be null"); this.l = l == null ? ClassLoader.getSystemClassLoader() : l; }
  @SuppressWarnings("unchecked") private synchronized List<Class<? extends S>> names() {
    if (n != null) return n; n = new ArrayList<>(); InputStream i = l.getResourceAsStream("META-INF/services/" + k.getName()); if (i == null) return n;
    try (BufferedReader r = new BufferedReader(new InputStreamReader(i, java.nio.charset.StandardCharsets.UTF_8))) { String s; while ((s = r.readLine()) != null) { int c = s.indexOf('#'); if (c >= 0) s = s.substring(0, c); s = s.trim(); if (s.isEmpty()) continue; try { Class<?> z = Class.forName(s, false, l); if (!n.contains(z)) n.add((Class<? extends S>) z); } catch (ClassNotFoundException e) { throw new ServiceConfigurationError(k.getName() + ": Provider " + s + " not found"); } } } catch (IOException e) { throw new ServiceConfigurationError(k.getName() + ": Error reading configuration file", e); } return n;
  }
  private S make(Class<? extends S> z) { S o = m.get(z); if (o == null) try { o = z.getDeclaredConstructor().newInstance(); m.put(z, o); } catch (Throwable e) { throw new ServiceConfigurationError(k.getName() + ": Provider " + z.getName() + " could not be instantiated", e); } return o; }
  public Iterator<S> iterator() { Iterator<Class<? extends S>> i = names().iterator(); return new Iterator<S>() { public boolean hasNext() { return i.hasNext(); } public S next() { return make(i.next()); } }; }
  public Stream<Provider<S>> stream() { return names().stream().map(z -> new Provider<S>() { public Class<? extends S> type() { return z; } public S get() { return make(z); } }); }
  public Optional<S> findFirst() { Iterator<S> i = iterator(); return i.hasNext() ? Optional.of(i.next()) : Optional.empty(); } public void reload() { n = null; m.clear(); } public String toString() { return "java.util.ServiceLoader[" + k.getName() + "]"; }
  public static <S> ServiceLoader<S> load(Class<S> k, ClassLoader l) { return new ServiceLoader<>(k, l); } public static <S> ServiceLoader<S> load(Class<S> k) { return new ServiceLoader<>(k, Thread.currentThread().getContextClassLoader()); } public static <S> ServiceLoader<S> loadInstalled(Class<S> k) { return new ServiceLoader<>(k, null); } public static <S> ServiceLoader<S> load(ModuleLayer y, Class<S> k) { return new ServiceLoader<>(k, null); } static <S> ServiceLoader<S> load(Class<S> k, ClassLoader l, Module c) { return new ServiceLoader<>(k, l); }
}
