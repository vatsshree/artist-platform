import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { UsersService } from './users/users.service';
import { PostsService } from './posts/posts.service';
import { ProductsService } from './products/products.service';
import * as bcrypt from 'bcrypt';

async function seed() {
  console.log('🌱 Starting Artist Arena Cold-Start Seeding Script...');

  const app = await NestFactory.createApplicationContext(AppModule);
  const usersService = app.get(UsersService);
  const postsService = app.get(PostsService);
  const productsService = app.get(ProductsService);

  const sampleArtists = [
    {
      username: 'cyber_samurai',
      email: 'cyber@artistarena.com',
      password: 'password123',
      bio: 'Cyberpunk concept artist & 3D character sculptor.',
      location: 'Tokyo, Japan',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
      bannerUrl: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?auto=format&fit=crop&w=1000&q=80',
      posts: [
        {
          caption: 'Neon District 2099 — Digital concept art created in Procreate.',
          imageUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=80',
        },
        {
          caption: 'Futuristic Mecha Helmet study.',
          imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80',
        },
      ],
      products: [
        {
          title: 'Neon District 2099 Canvas Print (A2)',
          description: 'High resolution archival metallic print mounted on museum acrylic.',
          price: 2499,
          imageUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=80',
          creationTime: '3-5 Days',
          stock: 10,
          category: 'Custom Print',
        },
      ],
    },
    {
      username: 'pixel_wizard',
      email: 'pixel@artistarena.com',
      password: 'password123',
      bio: 'Indie game developer & pixel art animator.',
      location: 'Seoul, South Korea',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
      bannerUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1000&q=80',
      posts: [
        {
          caption: '8-Bit Retro Dungeon Room design.',
          imageUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80',
        },
      ],
      products: [
        {
          title: '8-Bit Retro Dungeon Poster',
          description: 'Limited edition 300GSM matte poster print with signed certificate.',
          price: 1299,
          imageUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80',
          creationTime: '2 Days',
          stock: 15,
          category: 'Custom Print',
        },
      ],
    },
    {
      username: 'mona_lisa_v2',
      email: 'mona@artistarena.com',
      password: 'password123',
      bio: 'Renaissance digital oil painting & classical portraiture.',
      location: 'Paris, France',
      avatarUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
      bannerUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=1000&q=80',
      posts: [
        {
          caption: 'Portrait of Seraphina — Digital oil on canvas texture.',
          imageUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=800&q=80',
        },
      ],
      products: [
        {
          title: 'Portrait of Seraphina Oil Canvas Copy',
          description: 'Textured oil-painted canvas wrap, framed in dark walnut wood.',
          price: 3899,
          imageUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=800&q=80',
          creationTime: '5-7 Days',
          stock: 5,
          category: 'Custom Print',
        },
      ],
    },
    {
      username: 'canvas_queen',
      email: 'canvas@artistarena.com',
      password: 'password123',
      bio: 'Traditional acrylic painter blending Indian folklore and modern abstract art.',
      location: 'Mumbai, India',
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80',
      bannerUrl: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=1000&q=80',
      posts: [
        {
          caption: 'Vibrant Harmony — Acrylic explosion on 24x36 canvas print.',
          imageUrl: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=800&q=80',
        },
      ],
      products: [
        {
          title: 'Vibrant Harmony Original Acrylic Print',
          description: 'Hand-signed acrylic art print on heavy cotton canvas.',
          price: 1999,
          imageUrl: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=800&q=80',
          creationTime: '3-4 Days',
          stock: 8,
          category: 'Custom Print',
        },
      ],
    },
    {
      username: 'vector_ninja',
      email: 'vector@artistarena.com',
      password: 'password123',
      bio: 'Minimalist vector illustrator & brand designer.',
      location: 'Berlin, Germany',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
      posts: [
        {
          caption: 'Geometric Mountain Sunset — Illustrator vector print.',
          imageUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=800&q=80',
        },
      ],
      products: [
        {
          title: 'Geometric Mountain Sunset Vector Print',
          description: 'Clean vector illustration printed on satin fine art paper.',
          price: 1499,
          imageUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=800&q=80',
          creationTime: '2 Days',
          stock: 12,
          category: 'Digital Art',
        },
      ],
    },
  ];

  for (const artist of sampleArtists) {
    let user = await usersService.findByEmail(artist.email);
    if (!user) {
      const hashedPassword = await bcrypt.hash(artist.password, 10);
      user = await usersService.create({
        username: artist.username,
        email: artist.email,
        password: hashedPassword,
        bio: artist.bio,
        location: artist.location,
        avatarUrl: artist.avatarUrl,
        bannerUrl: artist.bannerUrl,
      });
      console.log(`✅ Created Seed Artist: @${user.username} (${user.location})`);
    } else {
      console.log(`ℹ️ Artist @${user.username} already exists.`);
    }

    // Seed artwork posts for this artist
    for (const p of artist.posts) {
      try {
        await postsService.createPost({
          caption: p.caption,
          imageUrl: p.imageUrl,
        }, user.id);
        console.log(`   🎨 Published artwork: "${p.caption.slice(0, 30)}..."`);
      } catch (err) {
        // Skip duplicate seeding errors
      }
    }

    // Seed products for this artist
    if (artist.products) {
      for (const prod of artist.products) {
        try {
          await productsService.createProduct(prod, user.id);
          console.log(`   🛒 Listed shop print: "${prod.title}" (₹${prod.price})`);
        } catch (err) {
          // Skip duplicate seeding errors
        }
      }
    }
  }

  console.log('🎉 Cold-Start Seeding Completed Successfully!');
  await app.close();
}

seed().catch((err) => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
